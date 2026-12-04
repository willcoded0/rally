import base64, io, warnings
from PIL import Image, ImageOps
Image.MAX_IMAGE_PIXELS = 16000000

def normalize_photo(value):
    if value in [None, '']: return None
    if not isinstance(value, str) or len(value)>250000 or not value.startswith(('data:image/jpeg;base64,', 'data:image/png;base64,', 'data:image/webp;base64,')):
        raise ValueError('Choose a JPEG, PNG or WebP photo under 180 KB')
    try:
        raw = base64.b64decode(value.split(',', 1)[1], validate=True)
        with warnings.catch_warnings():
            warnings.simplefilter('error', Image.DecompressionBombWarning)
            image = Image.open(io.BytesIO(raw)); image.load()
            image = ImageOps.exif_transpose(image).convert('RGB')
            image = ImageOps.fit(image, (192, 192))
            out = io.BytesIO(); image.save(out, 'JPEG', quality=82)
        return 'data:image/jpeg;base64,'+base64.b64encode(out.getvalue()).decode()
    except Exception as e: raise ValueError('That photo could not be read. Try a different image.') from e
