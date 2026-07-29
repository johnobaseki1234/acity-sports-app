"""
FENRIX — THE COLLEGIATE SPORTS OS · 5s CINEMATIC PRODUCT SHOWCASE
Blender Python API (bpy) production build — ray-traced Cycles render.

Usage (headless):
    blender -b -P fenrix_showcase.py                     # full 1080p video render
    blender -b -P fenrix_showcase.py -- --still 145      # single validation frame (PNG)
    blender -b -P fenrix_showcase.py -- --quick          # fast 720p preview video

Coordinate convention: the device and its UI are authored in "web space"
(X right, Y up, Z toward viewer) exactly as specced, parented under a root
empty that carries one X+90° rotation into Blender's Z-up world. World-space
items (camera, lights) map through w2b(): (x, y, z)web -> (x, -z, y)blender.

Timeline (30 fps, frames 1..151 == t 0.0..5.0 s):
    A 0.0-1.5  Macro Edge Sweep        (linear pan, f/1.4 razor DoF)
    B 1.5-3.0  Infinite Feed Cascade   (vertical arc, high-velocity scroll)
    C 3.0-4.5  Pull-Back & Orbit       (expo decel, 45° Y-orbit peak)
    D 4.5-5.0  Telemetry Freeze-Frame  (front lock, elastic scroll settle,
                                        search flash, telemetry ignition)
"""

import bpy
import bmesh
import math
import os
import sys

# ============================================================================
# CONFIG
# ============================================================================
FPS          = 30
FRAME_START  = 1
FRAME_END    = 151                      # t = (frame-1)/FPS -> 0.0 .. 5.0 s
RES_X, RES_Y = 1920, 1080
SAMPLES      = 64

VOLT     = (0.635, 1.0, 0.0, 1.0)       # #CCFF00 (linearized approximation)
CRIMSON  = (0.76, 0.001, 0.006, 1.0)    # #E50914
SLATE    = (0.25, 0.31, 0.39, 1.0)      # #8A95A5
WHITE    = (1.0, 1.0, 1.0, 1.0)
UI_BASE  = (0.0035, 0.004, 0.0045, 1.0) # #0C0D0E
CARD_BG  = (0.006, 0.007, 0.009, 1.0)
CHARCOAL = (0.005, 0.0055, 0.006, 1.0)  # #121416

# Device dimensions (spec)
DEV_W, DEV_H, DEV_D = 1.0, 2.15, 0.08
CORNER_R            = 0.12
BEZEL               = 0.035
SCREEN_W            = DEV_W - 2 * BEZEL     # 0.93
SCREEN_H            = DEV_H - 2 * BEZEL     # 2.08
SCREEN_R            = 0.085

# UI pixel-space -> world-unit conversion (768x1720 canvas ~ screen area)
PX          = SCREEN_H / 1720.0
RIBBON_H    = 0.12 * SCREEN_H               # top 12%%
CARD_H_PX, CARD_GAP_PX = 432, 20
CARD_PITCH  = (CARD_H_PX + CARD_GAP_PX) * PX
CARD_W      = SCREEN_W
CARD_H      = CARD_H_PX * PX
N_CARDS     = 20

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
QUICK = "--quick" in ARGS
STILL = int(ARGS[ARGS.index("--still") + 1]) if "--still" in ARGS else None

# Hardcoded paths: __file__ is undefined when this script is exec()'d from
# Blender's interactive Python console, so the script dir cannot be derived.
SCRIPT_DIR = r'C:\Users\User\Documents\acity-sports-app\scripts\showcase'
OUT_DIR = os.path.join(SCRIPT_DIR, "render_output")
os.makedirs(OUT_DIR, exist_ok=True)


def t_of(frame):
    return (frame - FRAME_START) / FPS


def frame_of(t):
    return FRAME_START + t * FPS


def w2b(v):
    """Web-space (Y up, Z to viewer) -> Blender world (Z up, -Y to viewer)."""
    return (v[0], -v[2], v[1])


def smoothstep(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)          # f(t) = 3t^2 - 2t^3


def lerp(a, b, t):
    return a + (b - a) * t


def ease_out_expo(t):
    return 1.0 if t >= 1.0 else 1 - pow(2, -8 * t)


# ============================================================================
# PHASE 1 — ENVIRONMENT SETUP, LIGHTING VECTORS, MATERIAL DEFINITIONS
# ============================================================================

def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scn = bpy.context.scene
    scn.render.engine = "CYCLES"
    scn.render.fps = FPS
    scn.frame_start = FRAME_START
    scn.frame_end = FRAME_END
    scn.render.resolution_x = 1280 if QUICK else RES_X
    scn.render.resolution_y = 720 if QUICK else RES_Y
    scn.cycles.samples = 16 if QUICK else SAMPLES
    scn.cycles.use_denoising = True
    scn.render.use_persistent_data = True   # keep BVH/shaders between frames
    scn.render.use_motion_blur = True
    scn.render.motion_blur_shutter = 0.5
    scn.cycles.transparent_max_bounces = 32
    # Pitch-black cosmic void
    world = bpy.data.worlds.new("Void")
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (0, 0, 0, 1)
    bg.inputs[1].default_value = 0.0
    scn.world = world
    return scn


def enable_gpu(scn):
    """Prefer GPU (OptiX > CUDA > HIP); silently fall back to CPU."""
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        for backend in ("OPTIX", "CUDA", "HIP"):
            try:
                prefs.compute_device_type = backend
                prefs.get_devices()
                gpus = [d for d in prefs.devices if d.type != "CPU"]
                if gpus:
                    for d in prefs.devices:
                        d.use = True
                    scn.cycles.device = "GPU"
                    print(f"[fenrix] GPU render via {backend}: "
                          f"{', '.join(d.name for d in gpus)}")
                    return
            except Exception:
                continue
    except Exception:
        pass
    scn.cycles.device = "CPU"
    print("[fenrix] no GPU backend available — rendering on CPU")


def set_input(node, names, value):
    """Cross-version Principled input setter (4.x renamed several sockets)."""
    for n in names:
        if n in node.inputs:
            node.inputs[n].default_value = value
            return
    print(f"[fenrix] warning: none of {names} on {node.name}")


def make_chassis_material():
    mat = bpy.data.materials.new("FenrixChassis")
    mat.use_nodes = True
    p = mat.node_tree.nodes["Principled BSDF"]
    set_input(p, ["Base Color"], CHARCOAL)
    set_input(p, ["Metallic"], 0.92)
    set_input(p, ["Roughness"], 0.38)
    set_input(p, ["Coat Weight", "Clearcoat"], 1.0)
    set_input(p, ["Coat Roughness", "Clearcoat Roughness"], 0.1)
    return mat


def make_glass_material():
    mat = bpy.data.materials.new("FenrixCoverGlass")
    mat.use_nodes = True
    p = mat.node_tree.nodes["Principled BSDF"]
    set_input(p, ["Base Color"], (1, 1, 1, 1))
    set_input(p, ["Roughness"], 0.04)
    set_input(p, ["IOR"], 1.52)
    set_input(p, ["Transmission Weight", "Transmission"], 0.95)
    return mat


def make_fade_group(name):
    """Node group holding one shared Value ('fade') — keyframing it animates
    every material that instances the group (overlay fade-ins)."""
    g = bpy.data.node_groups.new(name, "ShaderNodeTree")
    g.interface.new_socket("Fade", in_out="OUTPUT", socket_type="NodeSocketFloat")
    val = g.nodes.new("ShaderNodeValue")
    val.name = "fade"
    val.outputs[0].default_value = 0.0
    out = g.nodes.new("NodeGroupOutput")
    g.links.new(val.outputs[0], out.inputs[0])
    return g


def keyframe_fade(group, points):
    """points: list of (time_s, value)."""
    val = group.nodes["fade"]
    for t, v in points:
        val.outputs[0].default_value = v
        val.outputs[0].keyframe_insert("default_value", frame=frame_of(t))


def make_box_mask_group(name, anchor, x_half, y_min, y_max):
    """Object-space box test against the screen anchor: geometry outside the
    box renders fully transparent (light still passes — no shadowing). The
    feed uses y_max at the ribbon line so cards scroll UNDER the score strip,
    exactly like the canvas clip in the WebGL build."""
    g = bpy.data.node_groups.new(name, "ShaderNodeTree")
    g.interface.new_socket("Shader", in_out="INPUT", socket_type="NodeSocketShader")
    g.interface.new_socket("Shader", in_out="OUTPUT", socket_type="NodeSocketShader")
    n_in = g.nodes.new("NodeGroupInput")
    n_out = g.nodes.new("NodeGroupOutput")
    tc = g.nodes.new("ShaderNodeTexCoord")
    tc.object = anchor
    sep = g.nodes.new("ShaderNodeSeparateXYZ")
    g.links.new(tc.outputs["Object"], sep.inputs[0])

    def math_node(op, a_src, b_val):
        m = g.nodes.new("ShaderNodeMath")
        m.operation = op
        g.links.new(a_src, m.inputs[0])
        m.inputs[1].default_value = b_val
        return m

    ax = math_node("ABSOLUTE", sep.outputs["X"], 0)
    in_x = math_node("LESS_THAN", ax.outputs[0], x_half)
    above = math_node("GREATER_THAN", sep.outputs["Y"], y_min)
    below = math_node("LESS_THAN", sep.outputs["Y"], y_max)

    m1 = g.nodes.new("ShaderNodeMath")
    m1.operation = "MULTIPLY"
    g.links.new(in_x.outputs[0], m1.inputs[0])
    g.links.new(above.outputs[0], m1.inputs[1])
    m2 = g.nodes.new("ShaderNodeMath")
    m2.operation = "MULTIPLY"
    g.links.new(m1.outputs[0], m2.inputs[0])
    g.links.new(below.outputs[0], m2.inputs[1])

    transp = g.nodes.new("ShaderNodeBsdfTransparent")
    mix = g.nodes.new("ShaderNodeMixShader")
    g.links.new(m2.outputs[0], mix.inputs["Fac"])
    g.links.new(transp.outputs[0], mix.inputs[1])
    g.links.new(n_in.outputs[0], mix.inputs[2])
    g.links.new(mix.outputs[0], n_out.inputs[0])
    return g


def make_emission_mat(name, color, strength, mask_group=None, fade_group=None,
                      alpha=1.0):
    """UI emissive material. Volt accents run at strength 2.5 per spec.
    Optional screen-mask clipping and shared fade-in factor."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = color
    em.inputs["Strength"].default_value = strength
    shader_out = em.outputs[0]

    if alpha < 1.0 or fade_group is not None:
        transp = nt.nodes.new("ShaderNodeBsdfTransparent")
        mix = nt.nodes.new("ShaderNodeMixShader")
        fac = nt.nodes.new("ShaderNodeMath")
        fac.operation = "MULTIPLY"
        fac.inputs[0].default_value = alpha
        fac.inputs[1].default_value = 1.0
        if fade_group is not None:
            fg = nt.nodes.new("ShaderNodeGroup")
            fg.node_tree = fade_group
            nt.links.new(fg.outputs[0], fac.inputs[1])
        nt.links.new(fac.outputs[0], mix.inputs["Fac"])
        nt.links.new(transp.outputs[0], mix.inputs[1])
        nt.links.new(shader_out, mix.inputs[2])
        shader_out = mix.outputs[0]

    if mask_group is not None:
        mg = nt.nodes.new("ShaderNodeGroup")
        mg.node_tree = mask_group
        nt.links.new(shader_out, mg.inputs[0])
        shader_out = mg.outputs[0]

    nt.links.new(shader_out, out.inputs["Surface"])
    return mat


def build_lights():
    """Dual three-point tactical rig, spec coordinates through w2b()."""
    def spot(name, loc_w, aim_w, color, energy, size_rad):
        data = bpy.data.lights.new(name, "SPOT")
        data.color = color[:3]
        data.energy = energy
        data.spot_size = size_rad
        data.spot_blend = 0.6
        ob = bpy.data.objects.new(name, data)
        ob.location = w2b(loc_w)
        bpy.context.collection.objects.link(ob)
        aim = bpy.data.objects.new(name + "Aim", None)
        aim.location = w2b(aim_w)
        bpy.context.collection.objects.link(aim)
        con = ob.constraints.new("TRACK_TO")
        con.target = aim
        con.track_axis = "TRACK_NEGATIVE_Z"
        con.up_axis = "UP_Y"
        return ob

    # Key — The Volt Flare: aggressive neon spot on the left chamfer
    spot("KeyVoltFlare", (-2.5, 1.5, 3.0), (-0.5, 0.3, 0.05),
         VOLT, 800, 1.1)
    # Rim — The Silhouette Popper: razor white beam from dead behind
    spot("RimSilhouette", (0.0, 0.0, -3.0), (0.0, 0.0, 0.0),
         WHITE, 600, 0.56)
    # Fill — The Tactical Slate: cold, low, form-revealing
    fill_data = bpy.data.lights.new("FillSlate", "AREA")
    fill_data.color = SLATE[:3]
    fill_data.energy = 60
    fill_data.size = 2.0
    fill = bpy.data.objects.new("FillSlate", fill_data)
    fill.location = w2b((3.0, -1.0, 1.5))
    bpy.context.collection.objects.link(fill)
    fill_aim = bpy.data.objects.new("FillAim", None)
    fill_aim.location = (0, 0, 0)
    bpy.context.collection.objects.link(fill_aim)
    con = fill.constraints.new("TRACK_TO")
    con.target = fill_aim
    con.track_axis = "TRACK_NEGATIVE_Z"
    con.up_axis = "UP_Y"

    # Volt spill — ignites on the telemetry freeze-frame (keyframed in Phase 3)
    spill_data = bpy.data.lights.new("VoltSpill", "POINT")
    spill_data.color = VOLT[:3]
    spill_data.energy = 0.0
    spill_data.shadow_soft_size = 0.3
    spill = bpy.data.objects.new("VoltSpill", spill_data)
    spill.location = w2b((0.0, 0.0, 0.5))
    bpy.context.collection.objects.link(spill)
    return spill


# ============================================================================
# PHASE 2 — MESH GENERATION AND UI CONSTRUCTION
# ============================================================================

def link(ob, parent=None):
    bpy.context.collection.objects.link(ob)
    if parent is not None:
        ob.parent = parent
    return ob


def rounded_rect_mesh(name, w, h, r, seg=10):
    """Filled rounded-rectangle face in local XY (web screen plane)."""
    verts = []
    cx, cy = w / 2 - r, h / 2 - r
    corners = [(cx, cy, 0), (-cx, cy, math.pi / 2),
               (-cx, -cy, math.pi), (cx, -cy, 3 * math.pi / 2)]
    for px, py, a0 in corners:
        for i in range(seg + 1):
            a = a0 + (math.pi / 2) * i / seg
            verts.append((px + r * math.cos(a), py + r * math.sin(a)))
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bm_verts = [bm.verts.new((x, y, 0)) for x, y in verts]
    bm.faces.new(bm_verts)
    bm.to_mesh(mesh)
    bm.free()
    return bpy.data.objects.new(name, mesh)


def plane(name, w, h, mat, loc=(0, 0, 0), parent=None):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    vs = [bm.verts.new(p) for p in
          ((-w / 2, -h / 2, 0), (w / 2, -h / 2, 0),
           (w / 2, h / 2, 0), (-w / 2, h / 2, 0))]
    bm.faces.new(vs)
    bm.to_mesh(mesh)
    bm.free()
    ob = bpy.data.objects.new(name, mesh)
    ob.location = loc
    ob.data.materials.append(mat)
    return link(ob, parent)


def text(name, body, size, mat, loc=(0, 0, 0), parent=None, align="CENTER"):
    data = bpy.data.curves.new(name, type="FONT")
    data.body = body
    data.size = size
    data.align_x = align
    data.align_y = "CENTER"
    ob = bpy.data.objects.new(name, data)
    ob.location = loc
    ob.data.materials.append(mat)
    return link(ob, parent)


def build_device(mats, mask_group, fades):
    """Everything device-local is authored in web coordinates under DeviceRoot,
    which carries the single X+90° rotation into Blender's Z-up world."""
    root = bpy.data.objects.new("DeviceRoot", None)
    root.rotation_euler = (math.radians(90), 0, 0)
    link(root)

    # --- Chassis: rounded rect + solidify + chamfer bevel -------------------
    chassis = rounded_rect_mesh("Chassis", DEV_W, DEV_H, CORNER_R, seg=12)
    chassis.data.materials.append(mats["chassis"])
    link(chassis, root)
    sol = chassis.modifiers.new("Body", "SOLIDIFY")
    sol.thickness = DEV_D - 0.016
    sol.offset = 0.0
    bev = chassis.modifiers.new("Chamfer", "BEVEL")
    bev.width = 0.008
    bev.segments = 3

    # --- Screen anchor (mask reference) + UI base panel ----------------------
    anchor = bpy.data.objects.new("ScreenAnchor", None)
    anchor.location = (0, 0, 0.041)
    link(anchor, root)

    ui_base = rounded_rect_mesh("UIBase", SCREEN_W, SCREEN_H, SCREEN_R)
    ui_base.location = (0, 0, 0.041)
    ui_base.data.materials.append(mats["ui_base"])
    link(ui_base, root)

    # --- Layer 01: live-score ribbon (top 12%) -------------------------------
    # Sits ABOVE the feed layer (z 0.0416+) and uses unmasked materials — the
    # feed's box mask stops cards at the ribbon line underneath it.
    rib_y = SCREEN_H / 2 - RIBBON_H / 2
    plane("Ribbon", SCREEN_W, RIBBON_H, mats["ui_base"],
          (0, rib_y, 0.0416), root)
    z = 0.0418
    beacon = rounded_rect_mesh("LiveBeacon", 0.024, 0.024, 0.012, seg=8)
    beacon.location = (-SCREEN_W / 2 + 0.05, rib_y, z)
    beacon.data.materials.append(mats["volt_r"])
    link(beacon, root)
    text("LiveTag", "LIVE", 0.045, mats["volt_r"],
         (-SCREEN_W / 2 + 0.075, rib_y, z), root, align="LEFT")
    text("ClockTag", "Q4 04:12", 0.04, mats["slate_r"],
         (SCREEN_W / 2 - 0.05, rib_y, z), root, align="RIGHT")
    text("HomeCode", "SNI", 0.042, mats["white_r"], (-0.19, rib_y, z), root)
    text("AwayCode", "OLY", 0.042, mats["white_r"], (0.19, rib_y, z), root)
    s68 = text("Score68", "68 – 62", 0.055, mats["volt_r"], (0, rib_y, z), root)
    s70 = text("Score70", "70 – 62", 0.055, mats["volt_r"], (0, rib_y, z), root)
    # score ticks +2 at t=2.55 — constant-interpolation visibility swap
    tick = int(frame_of(2.55))
    for ob, before, after in ((s68, False, True), (s70, True, False)):
        ob.hide_render = before
        ob.keyframe_insert("hide_render", frame=FRAME_START)
        ob.hide_render = after
        ob.keyframe_insert("hide_render", frame=tick)

    # --- Layer 02: infinite feed — 16:9 flyer stack under FeedRoot -----------
    feed = bpy.data.objects.new("FeedRoot", None)
    feed.location = (0, 0, 0.0413)
    link(feed, root)

    defs = [("SNIPERS", "OLYMPUS", "ACBL SEASON 8 · MATCHDAY 12", mats["volt"]),
            ("REAPERS", "VETERANS", "ACBL SEASON 8 · MATCHDAY 12", mats["crimson"]),
            ("DRAGONS", "FALCONS", "ACFL SEASON 1 · WEEK 6", mats["cyan"]),
            ("PLAYOFFS", "SEED RACE", "ACBL POST-SEASON · BEST OF 3", mats["volt"]),
            ("OLYMPUS", "REAPERS", "ACBL SEASON 8 · MATCHDAY 13", mats["amber"]),
            ("VETERANS", "SNIPERS", "ACBL SEASON 8 · MATCHDAY 13", mats["crimson"])]

    first_card_y = SCREEN_H / 2 - RIBBON_H - 0.02 - CARD_H / 2
    for k in range(N_CARDS):
        a, b, tag, accent = defs[k % len(defs)]
        cy = first_card_y - k * CARD_PITCH
        card = bpy.data.objects.new(f"Card{k}", None)
        card.location = (0, cy, 0)
        link(card, feed)
        plane(f"CardBG{k}", CARD_W, CARD_H, mats["card_bg"], (0, 0, 0), card)
        bar = plane(f"CardBar{k}", 0.012, 0.04, accent,
                    (-CARD_W / 2 + 0.05, CARD_H / 2 - 0.06, 0.0002), card)
        text(f"CardTag{k}", tag, 0.026, mats["slate"],
             (-CARD_W / 2 + 0.075, CARD_H / 2 - 0.06, 0.0002), card, "LEFT")
        text(f"CardA{k}", a, 0.075, mats["white"],
             (-CARD_W / 2 + 0.05, 0.10, 0.0002), card, "LEFT")
        text(f"CardVS{k}", "VS", 0.045, accent,
             (-CARD_W / 2 + 0.05, 0.015, 0.0002), card, "LEFT")
        text(f"CardB{k}", b, 0.075, mats["white"],
             (-CARD_W / 2 + 0.05, -0.075, 0.0002), card, "LEFT")
        text(f"CardWM{k}", "FENRIX", 0.028, mats["volt"],
             (CARD_W / 2 - 0.05, -CARD_H / 2 + 0.045, 0.0002), card, "RIGHT")

    # --- Layer 03: global search overlay (+0.002 Z) ---------------------------
    ov = bpy.data.objects.new("SearchRoot", None)
    ov.location = (0, 0, 0.043)
    link(ov, root)
    plane("SearchScrim", SCREEN_W, SCREEN_H, mats["scrim_search"], (0, 0, 0), ov)
    bar_y = SCREEN_H / 2 - 0.28
    plane("SearchBarBorder", 0.80, 0.115, mats["volt_fade_s"],
          (0, bar_y, 0.0002), ov)
    plane("SearchBarFill", 0.786, 0.101, mats["bar_fill"],
          (0, bar_y, 0.0004), ov)
    text("SearchHint", "Search teams, players, matches…", 0.036,
         mats["slate_fade_s"], (-0.33, bar_y, 0.0006), ov, "LEFT")
    text("Trending", "TRENDING", 0.028, mats["slate_fade_s"],
         (-0.36, bar_y - 0.14, 0.0004), ov, "LEFT")
    # chip widths sized to keep the whole row inside the 0.93 screen window
    chips = ["Snipers", "ACBL Playoffs", "Jonathan"]
    cx = -0.40
    for i, chip in enumerate(chips):
        wch = 0.05 + 0.022 * len(chip)
        plane(f"Chip{i}", wch, 0.07, mats["chip_bg"],
              (cx + wch / 2, bar_y - 0.24, 0.0004), ov)
        text(f"ChipT{i}", chip, 0.028, mats["volt_fade_s"],
             (cx + wch / 2, bar_y - 0.24, 0.0006), ov)
        cx += wch + 0.03

    # --- Layer 04: telemetry court — emissive wireframe vectors ---------------
    tel = bpy.data.objects.new("TelemetryRoot", None)
    tel.location = (0, 0, 0.0445)
    link(tel, root)
    plane("TelScrim", SCREEN_W, SCREEN_H, mats["scrim_tel"], (0, 0, 0), tel)

    def court_line(name, w, h, x, y):
        plane(name, w, h, mats["volt_fade_t"], (x, y, 0.0004), tel)

    top_y = SCREEN_H / 2 - 420 * PX
    cw, ch = 620 * PX, 720 * PX
    lw = 0.008
    cyc = top_y - ch / 2
    court_line("CourtT", cw, lw, 0, top_y)
    court_line("CourtB", cw, lw, 0, top_y - ch)
    court_line("CourtL", lw, ch, -cw / 2, cyc)
    court_line("CourtR", lw, ch, cw / 2, cyc)
    kw, kh = 220 * PX, 260 * PX
    court_line("KeyL", lw, kh, -kw / 2, top_y - kh / 2)
    court_line("KeyR", lw, kh, kw / 2, top_y - kh / 2)
    court_line("KeyB", kw, lw, 0, top_y - kh)
    court_line("Backboard", 180 * PX, lw, 0, top_y - 46 * PX)

    def court_circle(name, r, y, a0=0.0, a1=2 * math.pi):
        data = bpy.data.curves.new(name, "CURVE")
        data.dimensions = "3D"
        data.bevel_depth = 0.004
        sp = data.splines.new("POLY")
        n = 48
        sp.points.add(n)
        for i in range(n + 1):
            a = a0 + (a1 - a0) * i / n
            sp.points[i].co = (r * math.cos(a), y + r * math.sin(a), 0.0004, 1)
        ob = bpy.data.objects.new(name, data)
        ob.data.materials.append(mats["volt_fade_t"])
        link(ob, tel)

    court_circle("FTCircle", 84 * PX, top_y - kh)
    court_circle("Rim", 18 * PX, top_y - 78 * PX)
    court_circle("ThreeArc", 300 * PX, top_y - 78 * PX,
                 math.pi + 0.25, 2 * math.pi - 0.25)

    # heat plots — red-core radial blobs at shot zones. Unit planes scaled per
    # object: TexCoord "Object" reads pre-scale local coords, so the spherical
    # gradient hits zero exactly at every blob's edge regardless of radius.
    blobs = [(0, top_y - 100 * PX, 120), (-190 * PX, top_y - 320 * PX, 90),
             (210 * PX, top_y - 280 * PX, 80), (-60 * PX, top_y - 500 * PX, 70),
             (140 * PX, top_y - 560 * PX, 60)]
    for i, (bx, by, rpx) in enumerate(blobs):
        b = plane(f"Heat{i}", 1.0, 1.0, mats["heat"], (bx, by, 0.0003), tel)
        b.scale = (2 * rpx * PX, 2 * rpx * PX, 1.0)

    text("TelTitle", "SHOT TELEMETRY — LIVE", 0.048, mats["volt_fade_t"],
         (0, SCREEN_H / 2 - 300 * PX, 0.0004), tel)
    text("TelSub", "SNIPERS · FG 54% · REAL-TIME COORDINATE PLOT", 0.026,
         mats["slate_fade_t"], (0, SCREEN_H / 2 - 348 * PX, 0.0004), tel)

    # --- Cover glass ----------------------------------------------------------
    glass = rounded_rect_mesh("CoverGlass", SCREEN_W, SCREEN_H, SCREEN_R)
    glass.location = (0, 0, 0.047)
    glass.data.materials.append(mats["glass"])
    link(glass, root)

    # --- Rear detailing for the orbit pass ------------------------------------
    wm = text("BackMark", "FENRIX", 0.11, mats["volt_dim"],
              (0, -0.15, -0.0405), root)
    wm.rotation_euler = (0, math.pi, 0)
    cam_plate = rounded_rect_mesh("CamPlate", 0.22, 0.22, 0.11, seg=12)
    cam_plate.location = (-0.28, 0.86, -0.0405)
    cam_plate.data.materials.append(mats["chassis"])
    link(cam_plate, root)

    return root, anchor, feed


def make_heat_material():
    """Spherical-gradient heat plot: crimson core -> volt fringe -> transparent."""
    mat = bpy.data.materials.new("HeatBlob")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    grad = nt.nodes.new("ShaderNodeTexGradient")
    grad.gradient_type = "SPHERICAL"
    map_ = nt.nodes.new("ShaderNodeMapping")
    map_.inputs["Scale"].default_value = (2, 2, 2)
    nt.links.new(tc.outputs["Object"], map_.inputs[0])
    nt.links.new(map_.outputs[0], grad.inputs[0])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (0, 0, 0, 0)
    ramp.color_ramp.elements[1].position = 0.55
    ramp.color_ramp.elements[1].color = VOLT
    e = ramp.color_ramp.elements.new(1.0)
    e.color = CRIMSON
    nt.links.new(grad.outputs[0], ramp.inputs[0])
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Strength"].default_value = 2.5
    nt.links.new(ramp.outputs["Color"], em.inputs["Color"])
    transp = nt.nodes.new("ShaderNodeBsdfTransparent")
    mix = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(ramp.outputs["Alpha"], mix.inputs["Fac"])
    nt.links.new(transp.outputs[0], mix.inputs[1])
    nt.links.new(em.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs["Surface"])
    return mat


# ============================================================================
# PHASE 3 — ANIMATION MATRICES, KEYFRAME BAKING, RENDER CONFIGURATION
# ============================================================================

def camera_pose_web(t):
    """Same choreography math as the WebGL build (web coordinates)."""
    ribbon_y = SCREEN_H / 2 - 0.13
    if t < 1.5:
        u = max(0.0, min(1.0, t / 1.5))                      # linear pan
        pos = (lerp(-0.6, 0.45, u), lerp(0.9, 0.86, u), lerp(0.2, 0.24, u))
        look = (lerp(-0.32, 0.32, u), ribbon_y, 0.041)
        return pos, look, 1.4
    if t < 3.0:
        u = smoothstep((t - 1.5) / 1.5)
        pos = (lerp(0.45, 0, u) + 0.06 * math.sin(u * math.pi),
               lerp(0.86, 0, u), lerp(0.24, 1.05, u))
        look = (lerp(0.32, 0, u), lerp(ribbon_y, 0, u), 0.041)
        return pos, look, lerp(1.4, 2.8, u)
    if t < 4.5:
        u = ease_out_expo((t - 3.0) / 1.5)                   # expo decel
        yaw = -(math.pi / 4) * math.sin(math.pi * u)         # 45° orbit peak
        radius = lerp(1.05, 3.5, smoothstep(u))
        pos = (math.sin(yaw) * radius, 0.35 * math.sin(math.pi * u),
               math.cos(yaw) * radius)
        return pos, (0, 0, 0), lerp(2.8, 6.0, u)
    return (0, 0, 3.5), (0, 0, 0), 8.0                       # front lock


def scroll_velocity(t):
    """Feed velocity in world units/s (px profile x PX)."""
    if t < 1.5:
        return 0.0
    if t < 2.0:
        return 3400 * smoothstep((t - 1.5) / 0.5) * PX
    if t < 2.9:
        return 3400 * PX
    if t < 4.5:
        return lerp(3400, 220, smoothstep((t - 2.9) / 1.6)) * PX
    return 0.0


def bake_animation(cam, aim, feed, spill, fades):
    scn = bpy.context.scene

    # feed scroll integration state (underdamped spring settle after 4.5 s)
    s, v, settling, target = 0.0, 0.0, False, 0.0
    SUB = 4
    for frame in range(FRAME_START, FRAME_END + 1):
        t = t_of(frame)
        dt = (1.0 / FPS) / SUB
        for _ in range(SUB):
            tt = t  # integrate at frame time (profile is smooth)
            if tt < 4.5:
                v = scroll_velocity(tt)
                s += v * dt
            else:
                if not settling:
                    settling = True
                    target = round(s / CARD_PITCH) * CARD_PITCH
                a = -180 * (s - target) - 12 * v
                v += a * dt
                s += v * dt

        # camera + focus target + aperture
        pos, look, fstop = camera_pose_web(t)
        cam.location = w2b(pos)
        cam.keyframe_insert("location", frame=frame)
        aim.location = w2b(look)
        aim.keyframe_insert("location", frame=frame)
        cam.data.dof.aperture_fstop = fstop
        cam.data.dof.keyframe_insert("aperture_fstop", frame=frame)

        # feed scroll (device-local: web +Y == screen-up under DeviceRoot)
        feed.location = (0.0, s, 0.0413)
        feed.keyframe_insert("location", frame=frame)

        # volt spill surge 4.5 -> 5.0 s
        surge = smoothstep((t - 4.7) / 0.3) if t >= 4.7 else 0.0
        spill.data.energy = 45.0 * surge
        spill.data.keyframe_insert("energy", frame=frame)

    # overlay fade-ins (shared group Value nodes)
    keyframe_fade(fades["search"], [(4.50, 0.0), (4.55, 0.0), (4.70, 1.0)])
    keyframe_fade(fades["telemetry"], [(4.65, 0.0), (4.70, 0.0), (5.00, 1.0)])

    # constant interpolation for visibility swaps handled at creation time
    scn.frame_set(FRAME_START)


def build_camera():
    data = bpy.data.cameras.new("CineCam")
    data.lens = 35.0                     # 35mm eq -> 37.8° vertical FOV
    data.sensor_fit = "VERTICAL"
    data.sensor_height = 24.0
    data.clip_start = 0.01
    data.dof.use_dof = True
    cam = bpy.data.objects.new("CineCam", data)
    bpy.context.collection.objects.link(cam)
    aim = bpy.data.objects.new("CamAim", None)
    bpy.context.collection.objects.link(aim)
    con = cam.constraints.new("TRACK_TO")
    con.target = aim
    con.track_axis = "TRACK_NEGATIVE_Z"
    con.up_axis = "UP_Y"
    data.dof.focus_object = aim
    bpy.context.scene.camera = cam
    return cam, aim


def build_compositor(scn):
    """Volt bloom via Glare node. Blender 5.x hosts the compositor in a
    standalone CompositorNodeTree on scene.compositing_node_group; 4.x uses
    the legacy scene.node_tree + Composite output node."""
    if hasattr(scn, "compositing_node_group"):
        nt = bpy.data.node_groups.new("FenrixComposite", "CompositorNodeTree")
        scn.compositing_node_group = nt
        nt.interface.new_socket("Image", in_out="OUTPUT",
                                socket_type="NodeSocketColor")
        out_node = nt.nodes.new("NodeGroupOutput")
    else:
        scn.use_nodes = True
        nt = scn.node_tree
        nt.nodes.clear()
        out_node = nt.nodes.new("CompositorNodeComposite")

    rl = nt.nodes.new("CompositorNodeRLayers")
    glare = nt.nodes.new("CompositorNodeGlare")
    # option surface varies by version: <=4.3 exposes RNA props (glare_type,
    # mix, threshold); 5.x moved everything to node sockets including the
    # Type menu. Set whichever surface exists; defaults are acceptable.
    if hasattr(glare, "glare_type"):
        try:
            glare.glare_type = "BLOOM"
        except TypeError:
            glare.glare_type = "FOG_GLOW"
    if hasattr(glare, "mix"):
        glare.mix = -0.55
    if hasattr(glare, "threshold"):
        glare.threshold = 1.5
    # Size kept small — large bloom kernels fog the whole screen green and
    # destroy UI legibility (verified on frame-145 still)
    for sock_name, val in (("Type", "Bloom"), ("Threshold", 1.5),
                           ("Strength", 0.30), ("Size", 0.35)):
        if sock_name in glare.inputs:
            try:
                glare.inputs[sock_name].default_value = val
            except Exception:
                pass
    nt.links.new(rl.outputs["Image"], glare.inputs["Image"])
    nt.links.new(glare.outputs["Image"], out_node.inputs[0])


def configure_output(scn):
    if STILL is not None:
        scn.render.image_settings.file_format = "PNG"
        scn.render.filepath = os.path.join(
            OUT_DIR, f"fenrix-frame-{STILL:04d}.png")
    else:
        # Blender 5.x gates video formats behind media_type; 4.x exposes
        # FFMPEG directly on file_format.
        if hasattr(scn.render.image_settings, "media_type"):
            scn.render.image_settings.media_type = "VIDEO"
        scn.render.image_settings.file_format = "FFMPEG"
        scn.render.ffmpeg.format = "MPEG4"
        scn.render.ffmpeg.codec = "H264"
        scn.render.ffmpeg.constant_rate_factor = "HIGH"
        suffix = "-quick" if QUICK else ""
        scn.render.filepath = os.path.join(
            OUT_DIR, f"fenrix-showcase{suffix}.mp4")


# ============================================================================
# EXECUTION
# ============================================================================

def main():
    scn = reset_scene()
    enable_gpu(scn)

    spill = build_lights()

    # material library
    fades = {"search": make_fade_group("FadeSearch"),
             "telemetry": make_fade_group("FadeTelemetry")}

    # anchor must exist before the mask group references it — create a
    # placeholder empty now; re-pointed to the in-device anchor after build.
    anchor_tmp = bpy.data.objects.new("MaskAnchorTmp", None)
    bpy.context.collection.objects.link(anchor_tmp)
    # Feed clip window: full screen width, floor to ceiling-at-ribbon-line —
    # cards vanish under the score strip and at the screen bottom edge.
    mask = make_box_mask_group("FeedMask", anchor_tmp, SCREEN_W / 2,
                               -SCREEN_H / 2, SCREEN_H / 2 - RIBBON_H)

    fs, ft = fades["search"], fades["telemetry"]
    mats = {
        "chassis":      make_chassis_material(),
        "glass":        make_glass_material(),
        "ui_base":      make_emission_mat("UIBase", UI_BASE, 1.0),
        # ribbon (unmasked — static inside the screen, drawn above the feed)
        "volt_r":       make_emission_mat("VoltRibbon", VOLT, 2.5),
        "white_r":      make_emission_mat("WhiteRibbon", WHITE, 1.6),
        "slate_r":      make_emission_mat("SlateRibbon", SLATE, 1.2),
        # feed (masked to the scroll window)
        "volt":         make_emission_mat("Volt", VOLT, 2.5, mask),
        "white":        make_emission_mat("UIWhite", WHITE, 1.6, mask),
        "slate":        make_emission_mat("UISlate", SLATE, 1.2, mask),
        "crimson":      make_emission_mat("Crimson", CRIMSON, 2.5, mask),
        "cyan":         make_emission_mat("Cyan", (0.02, 0.63, 0.85, 1), 2.5, mask),
        "amber":        make_emission_mat("Amber", (0.93, 0.33, 0.01, 1), 2.5, mask),
        "card_bg":      make_emission_mat("CardBG", CARD_BG, 1.0, mask),
        "volt_dim":     make_emission_mat("VoltDim", VOLT, 1.2),
        "scrim_search": make_emission_mat("ScrimS", (0.001, 0.001, 0.001, 1),
                                          1.0, None, fs, alpha=0.72),
        "scrim_tel":    make_emission_mat("ScrimT", (0.001, 0.001, 0.001, 1),
                                          1.0, None, ft, alpha=0.85),
        "volt_fade_s":  make_emission_mat("VoltFadeS", VOLT, 2.5, None, fs),
        "slate_fade_s": make_emission_mat("SlateFadeS", SLATE, 1.2, None, fs),
        "bar_fill":     make_emission_mat("BarFill", (0.004, 0.005, 0.006, 1),
                                          1.0, None, fs),
        "chip_bg":      make_emission_mat("ChipBG", VOLT, 0.35, None, fs,
                                          alpha=0.35),
        "volt_fade_t":  make_emission_mat("VoltFadeT", VOLT, 2.5, None, ft),
        "slate_fade_t": make_emission_mat("SlateFadeT", SLATE, 1.2, None, ft),
        "heat":         None,
    }
    heat = make_heat_material()
    # heat blobs fade with telemetry: wrap through the fade group
    hf = heat.node_tree.nodes.new("ShaderNodeGroup")
    hf.node_tree = ft
    # multiply existing mix fac by fade
    mixn = next(n for n in heat.node_tree.nodes
                if n.bl_idname == "ShaderNodeMixShader")
    ramp = next(n for n in heat.node_tree.nodes
                if n.bl_idname == "ShaderNodeValToRGB")
    mul = heat.node_tree.nodes.new("ShaderNodeMath")
    mul.operation = "MULTIPLY"
    heat.node_tree.links.new(ramp.outputs["Alpha"], mul.inputs[0])
    heat.node_tree.links.new(hf.outputs[0], mul.inputs[1])
    heat.node_tree.links.new(mul.outputs[0], mixn.inputs["Fac"])
    mats["heat"] = heat

    root, anchor, feed = build_device(mats, mask, fades)
    # re-point the mask at the real in-device anchor
    for n in mask.nodes:
        if n.bl_idname == "ShaderNodeTexCoord":
            n.object = anchor
    bpy.data.objects.remove(anchor_tmp)

    cam, aim = build_camera()
    bake_animation(cam, aim, feed, spill, fades)
    build_compositor(scn)
    configure_output(scn)

    if STILL is not None:
        scn.frame_set(STILL)
        print(f"[fenrix] rendering validation frame {STILL} "
              f"(t={t_of(STILL):.2f}s) -> {scn.render.filepath}")
        bpy.ops.render.render(write_still=True)
    else:
        print(f"[fenrix] rendering {FRAME_END} frames -> {scn.render.filepath}")
        bpy.ops.render.render(animation=True)
    print("[fenrix] done.")


main()
