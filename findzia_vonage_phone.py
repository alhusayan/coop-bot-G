"""Vonage Verify v2 SMS for authenticated advertisers in supported markets. No automated retries."""
import os
import re
from uuid import UUID

import requests
from fastapi import HTTPException


class VonagePhone:
    consent_notice = 'listing-vonage-sms-v1'
    base = 'https://api.nexmo.com/v2/verify'

    def __init__(self):
        self.key = os.getenv('VONAGE_API_KEY', '').strip()
        self.secret = os.getenv('VONAGE_API_SECRET', '').strip()
        self.ready = bool(self.key and self.secret)

    def _call(self, path, data):
        try:
            response = requests.post(self.base + path, auth=(self.key, self.secret),
                                     json=data, timeout=(3, 8), allow_redirects=False)
            status = response.status_code
            if path and status == 400:
                return {}
            if path and status in (404, 409, 410):
                raise HTTPException(422, 'otp_expired')
            if status in (409, 429):
                raise HTTPException(429, 'otp_limit')
            if status == 401:
                raise HTTPException(503, 'otp_service_config')
            if status == 403:
                raise HTTPException(503, 'otp_provider_restricted')
            if status != (200 if path else 202):
                raise HTTPException(503, 'otp_unavailable')
            result = response.json()
            if not isinstance(result, dict):
                raise ValueError()
            return result
        except (requests.RequestException, ValueError):
            raise HTTPException(503, 'otp_unavailable') from None

    def start(self, phone, language):
        if not self.ready or not re.fullmatch(r'\+[1-9][0-9]{6,14}', phone):
            raise HTTPException(503, 'otp_route')
        result = self._call('', {'brand':'Findzia', 'code_length':6, 'channel_timeout':300,
                                 'workflow':[{'channel':'sms', 'to':phone[1:]}]})
        try:
            request_id = str(UUID(str(result.get('request_id'))))
        except ValueError:
            raise HTTPException(503, 'otp_unavailable') from None
        return 'vonage:' + request_id

    def check(self, sid, phone, code):
        if not self.ready or not re.fullmatch(r'\+[1-9][0-9]{6,14}', phone) or not sid.startswith('vonage:'):
            raise HTTPException(422, 'otp_expired')
        try:
            request_id = str(UUID(sid[7:]))
        except ValueError:
            raise HTTPException(422, 'otp_expired') from None
        result = self._call('/' + request_id, {'code':code})
        return result.get('status') == 'completed' and result.get('request_id') == request_id
