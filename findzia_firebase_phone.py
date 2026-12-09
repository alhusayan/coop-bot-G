"""Firebase Phone Authentication for advertiser contact numbers."""
import logging
import os
import re

import requests
from fastapi import HTTPException


log = logging.getLogger(__name__)
BROWSER_REASONS = frozenset("""
    too-many-requests quota-exceeded invalid-phone-number missing-phone-number
    captcha-check-failed invalid-app-credential missing-app-credential invalid-recaptcha-token
    recaptcha-not-enabled unauthorized-domain app-not-authorized invalid-api-key
    operation-not-allowed billing-not-enabled sms-region-not-allowed network-request-failed
    internal-error blocked-request invalid-app-id app-deleted sdk-load-failed unknown
    missing-recaptcha-token invalid-recaptcha-action timeout recaptcha-script-failed
    web-storage-unsupported operation-not-supported-in-this-environment invalid-origin
    unauthorized-continue-uri TypeError SecurityError AbortError NotAllowedError
""".split())


class FirebasePhone:
    consent_notice = 'listing-firebase-sms-v1'

    def __init__(self):
        self.api_key = os.environ.get('FINDZIA_FIREBASE_WEB_API_KEY', '').strip()
        self.project = os.environ.get('FINDZIA_FIREBASE_PROJECT_ID', '').strip()
        self.ready = bool(self.api_key and self.project)

    def web_config(self):
        return {'apiKey': self.api_key, 'projectId': self.project,
                'authDomain': f'{self.project}.firebaseapp.com'}

    @staticmethod
    def log_browser_failure(reason, stage, reference):
        safe_reason = 'unknown'
        if isinstance(reason, str) and (reason in BROWSER_REASONS or re.fullmatch(r'provider-code-[0-9]{1,3}', reason)):
            safe_reason = reason
        safe_stage = stage if stage in ('sdk', 'verifier', 'visible-captcha', 'firebase-request', 'captcha-completed') else 'unknown'
        log.warning('Firebase browser SMS delivery failed (client report): %s stage=%s ref=%s', safe_reason, safe_stage, reference)

    def call(self, method, data, language=''):
        headers = {'Referer': 'https://findzia.com/'}
        if isinstance(language, str) and re.fullmatch(r'[A-Za-z]{2}(?:-[A-Za-z]{2})?', language):
            headers['X-Firebase-Locale'] = language
        try:
            response = requests.post(
                'https://identitytoolkit.googleapis.com/v1/accounts:' + method,
                params={'key': self.api_key}, json=data, headers=headers,
                timeout=(3, 8), allow_redirects=False)
            body = response.json()
            if not isinstance(body, dict):
                raise ValueError()
        except (requests.RequestException, ValueError):
            log.warning('Firebase %s: connection or response decoding failed', method)
            raise HTTPException(503, 'otp_unavailable') from None
        if response.status_code == 200:
            return body
        error = body.get('error')
        message = str(error.get('message', '')) if isinstance(error, dict) else ''
        match = re.match(r'^([A-Z][A-Z_]{2,64})(?:\s|:|$)', message)
        reason = match.group(1) if match else 'UNKNOWN'
        log.warning('Firebase %s: HTTP %s, reason %s', method, response.status_code, reason)
        if reason == 'INVALID_CODE':
            raise HTTPException(422, 'otp_invalid')
        if reason in ('SESSION_EXPIRED', 'INVALID_SESSION_INFO'):
            raise HTTPException(422, 'otp_expired')
        if reason in ('TOO_MANY_ATTEMPTS_TRY_LATER', 'QUOTA_EXCEEDED') or response.status_code == 429:
            raise HTTPException(429, 'otp_limit')
        if reason == 'INVALID_PHONE_NUMBER':
            raise HTTPException(422, 'otp_mobile')
        if reason in ('CAPTCHA_CHECK_FAILED', 'INVALID_APP_CREDENTIAL', 'MISSING_APP_CREDENTIAL', 'INVALID_RECAPTCHA_TOKEN'):
            raise HTTPException(422, 'otp_captcha')
        if reason == 'SMS_REGION_NOT_ALLOWED':
            raise HTTPException(503, 'otp_route')
        if reason in ('OPERATION_NOT_ALLOWED', 'BILLING_NOT_ENABLED', 'API_KEY_INVALID', 'PERMISSION_DENIED'):
            raise HTTPException(503, 'otp_service_config')
        raise HTTPException(503, 'otp_unavailable')

    def start(self, phone, language, captcha):
        info = self.call('sendVerificationCode', {'phoneNumber': phone, 'recaptchaToken': captcha}, language)
        session = info.get('sessionInfo')
        if not isinstance(session, str) or not session:
            raise HTTPException(503, 'otp_unavailable')
        return 'firebase:' + session

    def check(self, sid, phone, code):
        if not sid.startswith('firebase:'):
            raise HTTPException(422, 'otp_expired')
        result = self.call('signInWithPhoneNumber', {'sessionInfo': sid[9:], 'code': code})
        if result.get('phoneNumber') != phone or not result.get('localId') or not result.get('idToken'):
            raise HTTPException(422, 'otp_invalid')
        return True
