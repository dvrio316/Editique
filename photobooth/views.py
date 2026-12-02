import base64
import datetime
import hashlib
import hmac
import io
import json
import qrcode
import requests

from django.conf import settings
from django.contrib.auth import authenticate, get_user_model, login, logout
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.db import transaction
from django.http import FileResponse, JsonResponse
from django.shortcuts import render
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt, ensure_csrf_cookie
from django.views.decorators.http import require_GET, require_http_methods, require_POST
from PIL import Image

from .models import BoothSession, Payment, Strip, Wallet

User = get_user_model()
MAX_UPLOAD = 10 * 1024 * 1024  # 10 MB
PRICE_PESOS = 20


def home(request):
    return render(request, 'photobooth/home.html')



def _cors(response):
    response['Access-Control-Allow-Origin'] = '*'
    response['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS'
    response['Access-Control-Allow-Headers'] = 'Content-Type, X-CSRFToken, Authorization, X-Device-Id'
    return response

def _err(message, status=400):
    return _cors(JsonResponse({'error': message}, status=status))

def _err_orig(message, status=400):
    return JsonResponse({'error': message}, status=status)


def _user(u):
    return {'id': u.id, 'username': u.username}


def _strip(s, request=None):
    url = s.image.url
    if request and not url.startswith('http'):
        url = request.build_absolute_uri(url)
    return {
        'id': s.id,
        'title': s.title,
        'url': url,
        'access_token': s.access_token,
        'created_at': s.created_at.isoformat() if s.created_at else None,
        'expires_at': s.expires_at.isoformat() if s.expires_at else None,
    }


def _body(request):
    try:
        return json.loads(request.body or b'{}')
    except ValueError:
        return {}


def _generate_qr_data_url(data_str):
    qr = qrcode.QRCode(
        version=1,
        error_correction=qrcode.constants.ERROR_CORRECT_M,
        box_size=10,
        border=2,
    )
    qr.add_data(data_str)
    qr.make(fit=True)
    img = qr.make_image(fill_color="#151515", back_color="#ffffff")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode('utf-8')


# ---------- auth ----------

@ensure_csrf_cookie
@require_http_methods(['GET', 'OPTIONS'])
def csrf(request):
    """Sets the csrftoken cookie. The frontend calls this once on load."""
    if request.method == 'OPTIONS':
        return _cors(JsonResponse({'ok': True}))
    return _cors(JsonResponse({'ok': True}))


@require_GET
def me(request):
    return JsonResponse({'user': _user(request.user) if request.user.is_authenticated else None})


@require_POST
def register(request):
    data = _body(request)
    username = (data.get('username') or '').strip()
    password = data.get('password') or ''
    if not username or not password:
        return _err('Username and password are required.')
    if User.objects.filter(username__iexact=username).exists():
        return _err('That username is taken.', 409)
    try:
        validate_password(password)
    except ValidationError as e:
        return _err(' '.join(e.messages))
    user = User.objects.create_user(username=username, password=password)
    login(request, user)
    return JsonResponse({'user': _user(user)}, status=201)


@require_POST
def login_view(request):
    data = _body(request)
    user = authenticate(request, username=(data.get('username') or '').strip(), password=data.get('password') or '')
    if user is None:
        return _err('Wrong username or password.', 401)
    login(request, user)
    return JsonResponse({'user': _user(user)})


@require_POST
def logout_view(request):
    logout(request)
    return JsonResponse({'ok': True})


# ---------- booth access (free trial + paid) ----------

def _wallet_key(request):
    """Logged-in users get their own wallet; guests use their device id."""
    if request.user.is_authenticated:
        return f'user:{request.user.id}'
    did = request.headers.get('X-Device-Id', '').strip()[:64]
    return f'device:{did}' if did else None


@csrf_exempt
@require_http_methods(['GET', 'OPTIONS'])
def booth_status(request):
    if request.method == 'OPTIONS':
        return _cors(JsonResponse({'ok': True}))
    key = _wallet_key(request)
    if not key:
        return _err('Missing device id.')
    w, _ = Wallet.objects.get_or_create(key=key)
    return _cors(JsonResponse({'free_available': not w.free_used, 'credits': w.credits, 'price': PRICE_PESOS}))


@csrf_exempt
@require_http_methods(['POST', 'OPTIONS'])
def booth_start(request):
    if request.method == 'OPTIONS':
        return _cors(JsonResponse({'ok': True}))
    key = _wallet_key(request)
    if not key:
        return _err('Missing device id.')
    with transaction.atomic():
        Wallet.objects.get_or_create(key=key)
        w = Wallet.objects.select_for_update().get(key=key)
        if not w.free_used:
            w.free_used = True
            kind = 'free'
        elif w.credits > 0:
            w.credits -= 1
            kind = 'paid'
        else:
            return _cors(JsonResponse({'error': 'payment_required', 'price': PRICE_PESOS}, status=402))
        w.save()
        session = BoothSession.objects.create(wallet=w, kind=kind)
    return _cors(JsonResponse({'ok': True, 'kind': kind, 'booth_token': session.token}))


@csrf_exempt
@require_http_methods(['POST', 'OPTIONS'])
def booth_checkout(request):
    if request.method == 'OPTIONS':
        return _cors(JsonResponse({'ok': True}))
    key = _wallet_key(request)
    if not key:
        return _err('Missing device id.')
    w, _ = Wallet.objects.get_or_create(key=key)
    res = requests.post(
        'https://api.paymongo.com/v1/checkout_sessions',
        auth=(settings.PAYMONGO_SECRET_KEY, ''),
        json={'data': {'attributes': {
            'line_items': [{'currency': 'PHP', 'amount': PRICE_PESOS * 100,
                            'name': 'Editique photobooth strip', 'quantity': 1}],
            'payment_method_types': ['gcash'],
            'success_url': f'{settings.FRONTEND_URL}/?paid=1',
            'cancel_url': f'{settings.FRONTEND_URL}/',
        }}},
        timeout=15,
    )
    if res.status_code >= 400:
        return _err('Could not start payment.', 502)
    data = res.json()['data']
    Payment.objects.create(wallet=w, checkout_id=data['id'])
    return _cors(JsonResponse({'checkout_url': data['attributes']['checkout_url']}))


def _valid_paymongo_signature(request):
    header = request.headers.get('Paymongo-Signature', '')
    parts = dict(p.split('=', 1) for p in header.split(',') if '=' in p)
    ts = parts.get('t')
    sig = parts.get('li') if settings.PAYMONGO_LIVE else parts.get('te')
    if not ts or not sig:
        return False
    expected = hmac.new(
        settings.PAYMONGO_WEBHOOK_SECRET.encode(),
        ts.encode() + b'.' + request.body,
        hashlib.sha256,
    ).hexdigest()
    return hmac.compare_digest(expected, sig)


@csrf_exempt
@require_POST
def paymongo_webhook(request):
    if not _valid_paymongo_signature(request):
        return JsonResponse({'error': 'bad signature'}, status=400)
    event = _body(request)['data']['attributes']
    if event['type'] == 'checkout_session.payment.paid':
        checkout_id = event['data']['id']
        with transaction.atomic():
            p = Payment.objects.select_for_update().filter(checkout_id=checkout_id).first()
            if p and p.status != 'paid':
                p.status = 'paid'
                p.save()
                w = Wallet.objects.select_for_update().get(pk=p.wallet_id)
                w.credits += 1
                w.save()
    return JsonResponse({'ok': True})


# ---------- strips ----------

@require_http_methods(['GET', 'POST'])
def strips(request):
    if not request.user.is_authenticated:
        return _err('Please log in.', 401)

    if request.method == 'GET':
        return JsonResponse({'strips': [_strip(s) for s in request.user.strips.all()]})

    image = request.FILES.get('image')
    if not image:
        return _err('No image uploaded.')
    if image.size > MAX_UPLOAD:
        return _err('Image is too large (max 10 MB).', 413)
    try:
        Image.open(image).verify()  # make sure it really is an image
    except Exception:
        return _err('The file must be a valid image.')
    image.seek(0)
    strip = Strip.objects.create(owner=request.user, title=(request.POST.get('title') or '')[:120], image=image)
    return JsonResponse({'strip': _strip(strip)}, status=201)


@require_http_methods(['DELETE'])
def strip_detail(request, pk):
    if not request.user.is_authenticated:
        return _err('Please log in.', 401)
    strip = request.user.strips.filter(pk=pk).first()
    if strip is None:
        return _err('Strip not found.', 404)
    strip.image.delete(save=False)
    strip.delete()
    return JsonResponse({'ok': True})


# ---------- finish & qr code sharing ----------

@csrf_exempt
@require_http_methods(['POST', 'OPTIONS'])
def finish_strip(request):
    """
    Finalize a customized photo strip, save it, set 24h expiration,
    and generate a unique QR code.
    Accessible to both logged-in users and guests, but only with a valid
    booth session (free trial or paid credit).
    """
    if request.method == 'OPTIONS':
        return _cors(JsonResponse({'ok': True}))

    image = request.FILES.get('image')
    if not image:
        return _err('No image uploaded.')
    if image.size > MAX_UPLOAD:
        return _err('Image is too large (max 10 MB).', 413)
    try:
        Image.open(image).verify()
    except Exception:
        return _err('The file must be a valid image.')
    image.seek(0)

    # payment check: the strip needs an unused booth session
    session = BoothSession.objects.filter(token=request.POST.get('booth_token', ''), used=False).first()
    if session is None:
        return _err('Please start a session first.', 402)

    now = timezone.now()
    expires_at = now + datetime.timedelta(hours=24)
    owner = request.user if request.user.is_authenticated else None
    title = (request.POST.get('title') or '')[:120]

    strip = Strip.objects.create(
        owner=owner,
        title=title,
        image=image,
        expires_at=expires_at,
    )

    # this session has now been used up
    session.used = True
    session.save(update_fields=['used'])

    # Determine base frontend origin for the QR code URL
    origin = request.POST.get('origin') or request.headers.get('Origin')
    if not origin:
        origin = request.build_absolute_uri('/')[:-1]
    origin = origin.rstrip('/')

    access_url = f"{origin}/?strip={strip.access_token}"
    qr_code_data = _generate_qr_data_url(access_url)

    return _cors(JsonResponse({
        'strip': _strip(strip, request),
        'access_token': strip.access_token,
        'access_url': access_url,
        'qr_code': qr_code_data,
        'expires_at': strip.expires_at.isoformat(),
    }, status=201))


@csrf_exempt
@require_http_methods(['GET', 'OPTIONS'])
def shared_strip(request, token):
    """
    Retrieve shared customized photo strip metadata by token.
    Validates token and backend 24-hour expiration.
    """
    if request.method == 'OPTIONS':
        return _cors(JsonResponse({'ok': True}))

    strip = Strip.objects.filter(access_token=token).first()
    if not strip:
        return _err('Invalid QR code. Photo strip not found.', 404)

    if strip.is_expired():
        return _cors(JsonResponse({
            'error': 'This QR code has expired. Please generate a new one to access your photo strip.',
            'expired': True,
        }, status=410))

    return _cors(JsonResponse({
        'strip': {
            'id': strip.id,
            'title': strip.title,
            'url': strip.image.url,
            'download_url': f"/api/strips/shared/{token}/download/",
            'created_at': strip.created_at.isoformat() if strip.created_at else None,
            'expires_at': strip.expires_at.isoformat() if strip.expires_at else None,
        }
    }))


@csrf_exempt
@require_http_methods(['GET', 'OPTIONS'])
def download_shared_strip(request, token):
    """
    Direct download endpoint for a shared customized photo strip with expiration check.
    """
    if request.method == 'OPTIONS':
        return _cors(JsonResponse({'ok': True}))

    strip = Strip.objects.filter(access_token=token).first()
    if not strip:
        return _err('Invalid QR code. Photo strip not found.', 404)

    if strip.is_expired():
        return JsonResponse({
            'error': 'This QR code has expired. Please generate a new one to access your photo strip.',
            'expired': True,
        }, status=410)

    try:
        response = FileResponse(strip.image.open('rb'), content_type='image/png')
        filename = f"editique-strip-{strip.id}.png"
        response['Content-Disposition'] = f'attachment; filename="{filename}"'
        return response
    except Exception:
        return _err('Could not read image file.', 500)


def shared_strip_page(request, token):
    """
    HTML fallback view when accessed directly via Django.
    """
    strip = Strip.objects.filter(access_token=token).first()
    if not strip:
        return render(request, 'photobooth/shared_strip.html', {
            'error': 'Invalid QR code. Photo strip not found.',
            'expired': False,
        }, status=404)

    if strip.is_expired():
        return render(request, 'photobooth/shared_strip.html', {
            'error': 'This QR code has expired. Please generate a new one to access your photo strip.',
            'expired': True,
        }, status=410)

    return render(request, 'photobooth/shared_strip.html', {
        'strip': strip,
        'download_url': f"/api/strips/shared/{token}/download/",
    })