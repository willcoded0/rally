import hashlib, hmac
from django.contrib.auth.hashers import BasePasswordHasher, mask_hash
class LegacyScryptHasher(BasePasswordHasher):
    algorithm = 'node_scrypt'
    def encode(self, password, salt):
        return f'{self.algorithm}${salt}${hashlib.scrypt(password.encode(), salt=salt.encode(), n=16384, r=8, p=1, dklen=64).hex()}'
    def verify(self, password, encoded):
        _, salt, _ = encoded.split('$', 2)
        return hmac.compare_digest(self.encode(password, salt), encoded)
    def safe_summary(self, encoded):
        a, s, h = encoded.split('$', 2)
        return {'algorithm': a, 'salt': mask_hash(s), 'hash': mask_hash(h)}
