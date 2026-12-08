from time import time

from django.core.cache import cache
from django.utils.crypto import salted_hmac
from redis.exceptions import RedisError
from rest_framework.exceptions import APIException
from rest_framework.throttling import BaseThrottle


class SubmissionThrottle(BaseThrottle):
    limit = 12
    window = 60

    def allow_request(self, request, view):
        if request.method != "POST":
            return True

        now = int(time())
        self.retry_after = self.window - now % self.window
        identity = salted_hmac("submission-rate", self.get_ident(request)).hexdigest()
        key = f"submission-rate:{identity}:{now // self.window}"

        try:
            if cache.add(key, 1, timeout=self.window * 2):
                return True
            return cache.incr(key) <= self.limit
        except RedisError as error:
            unavailable = APIException("Submission service is temporarily unavailable.")
            unavailable.status_code = 503
            raise unavailable from error

    def wait(self):
        return self.retry_after
