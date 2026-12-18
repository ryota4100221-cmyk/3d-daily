# 周回用：焼く前に、正投影のカメラで Cycles の絵を直接出して ref と比べる（状態 a）
import bpy, sys, os
argv = sys.argv[sys.argv.index('--') + 1:]
sc = bpy.context.scene
for o in sc.objects:
    if o.get('state'):
        o.hide_render = o['state'] != 'a'
    if o.get('bake') == 'skip':
        o.visible_camera = False
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam)
cam.data.type = 'ORTHO'; cam.data.ortho_scale = 14.4
cam.location = (0, -20, 0); cam.rotation_euler = (1.5707963, 0, 0)
sc.camera = cam
sc.render.engine = 'CYCLES'; sc.cycles.device = 'GPU'
pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'METAL'; pr.get_devices()
for d in pr.devices: d.use = True
sc.cycles.samples = int(argv[1]) if len(argv) > 1 else 48
sc.cycles.use_denoising = True
sc.render.resolution_x = 1440; sc.render.resolution_y = 900; sc.render.resolution_percentage = 100
sc.view_settings.view_transform = 'Standard'
sc.view_settings.exposure = float(argv[2]) if len(argv) > 2 else -3.0
sc.render.filepath = os.path.abspath(argv[0])
bpy.ops.render.render(write_still=True)
