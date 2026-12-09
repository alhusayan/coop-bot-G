"""Firebase Phone Authentication for advertiser contact numbers."""
import os
import re

import requests
from fastapi import HTTPException


class FirebasePhone:
    consent_notice = 'listing-firebase-sms-v1'

    def __init__(self):
        self.api_key = os.environ.get('FINDZIA_FIREBASE_WEB_API_KEY', '').strip()
        self.project = os.environ.get('FINDZIA_FIREBASE_PROJECT_ID', '').strip()
        self.ready = bool(self.api_key and self.project)

    def web_config(self):
        return {'apiKey': self.api_key, 'projectId': self.project,
                'authDomain': f'{self.project}.firebaseapp.com'}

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
            raise HTTPException(503, 'otp_unavailable') from None
        if response.status_code == 200:
            return body
        error = body.get('error')
        reason = str(error.get('message', '')).split(' : ')[0] if isinstance(error, dict) else ''
        if reason == 'INVALID_CODE':
            raise HTTPException(422, 'otp_invalid')
        if reason in ('SESSION_EXPIRED', 'INVALID_SESSION_INFO'):
            raise HTTPException(422, 'otp_expired')
        if reason in ('TOO_MANY_ATTEMPTS_TRY_LATER', 'QUOTA_EXCEEDED') or response.status_code == 429:
            raise HTTPException(429, 'otp_limit')
        if reason == 'INVALID_PHONE_NUMBER':
            raise HTTPException(422, 'otp_mobile')
        if reason in ('CAPTCHA_CHECK_FAILED', 'INVALID_APP_CREDENTIAL', 'MISSING_APP_CREDENTIAL'):
            raise HTTPException(422, 'otp_captcha')
        if reason in ('SMS_REGION_NOT_ALLOWED', 'OPERATION_NOT_ALLOWED', 'BILLING_NOT_ENABLED'):
            raise HTTPException(503, 'otp_provider_restricted')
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
