from PIL import Image, ImageEnhance, ImageOps

src = Image.open('/downloads/umbra-brown-green-dark-d56dfbde.png').convert('RGBA')
src.save('/downloads/umbra/assets/logo-ember.png')

# ash: pull the colour out, keep the glow faintly cool
ash = ImageEnhance.Color(src).enhance(0.12)
ash = ImageEnhance.Brightness(ash).enhance(1.06)
r, g, b, a = ash.split()
b = b.point(lambda v: min(255, int(v * 1.08)))
ash = Image.merge('RGBA', (r, g, b, a))
ash.save('/downloads/umbra/assets/logo-ash.png')

# jade: move the brown to green
r, g, b, a = src.split()
r = r.point(lambda v: int(v * 0.55))
g = g.point(lambda v: min(255, int(v * 1.12)))
b = b.point(lambda v: int(v * 0.88))
jade = Image.merge('RGBA', (r, g, b, a))
jade = ImageEnhance.Color(jade).enhance(1.25)
jade.save('/downloads/umbra/assets/logo-jade.png')

print('logo variants written')
