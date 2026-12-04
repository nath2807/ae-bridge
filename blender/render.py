# SPDX-License-Identifier: GPL-3.0-or-later
"""
Render Engine Setup and Multi-Pass Compositing Pipeline for Blender 4.2 / 5.x.
Configures Cycles / EEVEE Next, transparent alpha rendering, 16-bit PNG sequences,
and normalized Z-depth pass file output.
"""

import os
import sys
import bpy
from compat import get_eevee_engine_id, setup_color_management, setup_cycles_devices


def configure_render_settings(
    engine="eevee",
    quality="final",
    resolution=(1920, 1080),
    fps=30,
    start_frame=1,
    end_frame=90,
    passes=None,
    output_dir="./renders"
):
    """Configures the scene render engine, passes, resolution, and output file paths."""
    scene = bpy.context.scene
    passes = passes or []

    # 1. Resolution & Framerate
    scene.render.resolution_x = int(resolution[0])
    scene.render.resolution_y = int(resolution[1])
    scene.render.resolution_percentage = 100
    scene.render.fps = int(fps)
    scene.frame_start = int(start_frame)
    scene.frame_end = int(end_frame)

    # 2. Transparent background for AE compositing
    scene.render.film_transparent = True

    # 3. Color Management
    setup_color_management(scene, preferred="AgX")

    # 4. Engine Selection & Tuning
    engine_lower = engine.lower() if engine else "eevee"
    hw_info = {"device_type": "N/A", "device_name": "N/A"}

    if engine_lower == "cycles":
        scene.render.engine = "CYCLES"
        hw_info = setup_cycles_devices(scene)

        if quality == "preview":
            scene.cycles.samples = 24
            scene.cycles.use_denoising = True
        else:
            scene.cycles.samples = 128
            scene.cycles.use_denoising = True
            try:
                scene.cycles.denoiser = "OPENIMAGEDENOISE"
            except Exception:
                pass

        # Ray bounces
        scene.cycles.max_bounces = 8
        scene.cycles.diffuse_bounces = 4
        scene.cycles.glossy_bounces = 4
        scene.cycles.transmission_bounces = 8
        scene.cycles.transparent_max_bounces = 8

    else:
        # EEVEE / EEVEE Next
        eevee_id = get_eevee_engine_id()
        scene.render.engine = eevee_id

        # Modern EEVEE Next settings
        if hasattr(scene, "eevee"):
            eevee = scene.eevee
            if quality == "preview":
                if hasattr(eevee, "taa_render_samples"):
                    eevee.taa_render_samples = 16
            else:
                if hasattr(eevee, "taa_render_samples"):
                    eevee.taa_render_samples = 64
                if hasattr(eevee, "use_raytracing"):
                    eevee.use_raytracing = True

    # 5. Output Format: 16-bit RGBA PNG
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "16"
    scene.render.image_settings.compression = 15

    # Directory layout:
    # <output_dir>/color/frame_####.png
    # <output_dir>/depth/depth_####.png (if depth pass requested)
    color_dir = os.path.join(output_dir, "color").replace("\\", "/")
    os.makedirs(color_dir, exist_ok=True)
    scene.render.filepath = os.path.join(color_dir, "frame_").replace("\\", "/")

    # 6. Multi-Pass Compositor Routing (Depth, Mist, Shadow, Motion Vectors, Cryptomatte)
    normalized_passes = [str(p).strip().lower() for p in passes if p]
    supported_passes = {"depth", "mist", "shadow", "vector", "cryptomatte"}
    requested_passes = [p for p in normalized_passes if p in supported_passes]
    configured_passes = []
    pass_paths = {}

    if requested_passes:
        try:
            view_layer = scene.view_layers[0]
            if "depth" in requested_passes and hasattr(view_layer, "use_pass_z"):
                view_layer.use_pass_z = True
            if "mist" in requested_passes and hasattr(view_layer, "use_pass_mist"):
                view_layer.use_pass_mist = True
            if "shadow" in requested_passes:
                if hasattr(view_layer, "use_pass_shadow_catcher"):
                    view_layer.use_pass_shadow_catcher = True
                if hasattr(view_layer, "use_pass_shadow"):
                    view_layer.use_pass_shadow = True
            if "vector" in requested_passes and hasattr(view_layer, "use_pass_vector"):
                view_layer.use_pass_vector = True
            if "cryptomatte" in requested_passes and hasattr(view_layer, "use_pass_cryptomatte_object"):
                view_layer.use_pass_cryptomatte_object = True

            if hasattr(scene, "node_tree") and scene.node_tree is not None:
                scene.use_nodes = True
                tree = scene.node_tree
                nodes = tree.nodes
                links = tree.links
                nodes.clear()

                # Render Layers input
                rl_node = nodes.new("CompositorNodeRLayers")
                rl_node.location = (0, 0)

                # Composite output for main color sequence
                comp_node = nodes.new("CompositorNodeComposite")
                comp_node.location = (600, 0)
                if "Image" in rl_node.outputs:
                    links.new(rl_node.outputs["Image"], comp_node.inputs["Image"])

                y_offset = -250

                # A. Normalized Z-Depth Pass (16-bit BW PNG)
                if "depth" in requested_passes and "Depth" in rl_node.outputs:
                    depth_dir = os.path.join(output_dir, "depth").replace("\\", "/")
                    os.makedirs(depth_dir, exist_ok=True)

                    map_node = nodes.new("CompositorNodeMapRange")
                    map_node.location = (300, y_offset)
                    map_node.inputs["From Min"].default_value = 0.5
                    map_node.inputs["From Max"].default_value = 25.0
                    map_node.inputs["To Min"].default_value = 0.0
                    map_node.inputs["To Max"].default_value = 1.0
                    links.new(rl_node.outputs["Depth"], map_node.inputs["Value"])

                    file_out = nodes.new("CompositorNodeOutputFile")
                    file_out.location = (600, y_offset)
                    file_out.base_path = depth_dir
                    file_out.format.file_format = "PNG"
                    file_out.format.color_mode = "BW"
                    file_out.format.color_depth = "16"
                    file_out.file_slots[0].path = "depth_"
                    links.new(map_node.outputs["Value"], file_out.inputs[0])
                    configured_passes.append("depth")
                    pass_paths["depth"] = depth_dir
                    y_offset -= 220

                # B. Mist Pass (16-bit BW PNG)
                if "mist" in requested_passes and "Mist" in rl_node.outputs:
                    mist_dir = os.path.join(output_dir, "mist").replace("\\", "/")
                    os.makedirs(mist_dir, exist_ok=True)

                    mist_out = nodes.new("CompositorNodeOutputFile")
                    mist_out.location = (600, y_offset)
                    mist_out.base_path = mist_dir
                    mist_out.format.file_format = "PNG"
                    mist_out.format.color_mode = "BW"
                    mist_out.format.color_depth = "16"
                    mist_out.file_slots[0].path = "mist_"
                    links.new(rl_node.outputs["Mist"], mist_out.inputs[0])
                    configured_passes.append("mist")
                    pass_paths["mist"] = mist_dir
                    y_offset -= 220

                # C. Shadow Catcher / Shadow Pass (16-bit RGBA PNG for Multiply blending in AE)
                if "shadow" in requested_passes:
                    shadow_socket_name = None
                    if "Shadow Catcher" in rl_node.outputs:
                        shadow_socket_name = "Shadow Catcher"
                    elif "Shadow" in rl_node.outputs:
                        shadow_socket_name = "Shadow"
                    if shadow_socket_name:
                        shadow_dir = os.path.join(output_dir, "shadow").replace("\\", "/")
                        os.makedirs(shadow_dir, exist_ok=True)

                        shadow_out = nodes.new("CompositorNodeOutputFile")
                        shadow_out.location = (600, y_offset)
                        shadow_out.base_path = shadow_dir
                        shadow_out.format.file_format = "PNG"
                        shadow_out.format.color_mode = "RGBA"
                        shadow_out.format.color_depth = "16"
                        shadow_out.file_slots[0].path = "shadow_"
                        links.new(rl_node.outputs[shadow_socket_name], shadow_out.inputs[0])
                        configured_passes.append("shadow")
                        pass_paths["shadow"] = shadow_dir
                        y_offset -= 220

                # D. Optical Motion Vectors Pass (32-bit OpenEXR for RSMB / Vector Blur in AE)
                if "vector" in requested_passes and "Vector" in rl_node.outputs:
                    vector_dir = os.path.join(output_dir, "vector").replace("\\", "/")
                    os.makedirs(vector_dir, exist_ok=True)

                    vec_out = nodes.new("CompositorNodeOutputFile")
                    vec_out.location = (600, y_offset)
                    vec_out.base_path = vector_dir
                    vec_out.format.file_format = "OPEN_EXR"
                    vec_out.format.color_mode = "RGBA"
                    vec_out.format.color_depth = "32"
                    vec_out.file_slots[0].path = "vector_"
                    links.new(rl_node.outputs["Vector"], vec_out.inputs[0])
                    configured_passes.append("vector")
                    pass_paths["vector"] = vector_dir
                    y_offset -= 220

                # E. Object Cryptomatte Pass (32-bit OpenEXR for lossless per-object mattes in AE)
                if "cryptomatte" in requested_passes:
                    crypto_socket_name = None
                    if "CryptoObject00" in rl_node.outputs:
                        crypto_socket_name = "CryptoObject00"
                    else:
                        for out_key in rl_node.outputs:
                            if str(out_key).startswith("CryptoObject"):
                                crypto_socket_name = out_key
                                break
                    if crypto_socket_name:
                        crypto_dir = os.path.join(output_dir, "cryptomatte").replace("\\", "/")
                        os.makedirs(crypto_dir, exist_ok=True)

                        crypto_out = nodes.new("CompositorNodeOutputFile")
                        crypto_out.location = (600, y_offset)
                        crypto_out.base_path = crypto_dir
                        crypto_out.format.file_format = "OPEN_EXR"
                        crypto_out.format.color_mode = "RGBA"
                        crypto_out.format.color_depth = "32"
                        crypto_out.file_slots[0].path = "crypto_"
                        links.new(rl_node.outputs[crypto_socket_name], crypto_out.inputs[0])
                        configured_passes.append("cryptomatte")
                        pass_paths["cryptomatte"] = crypto_dir
                        y_offset -= 220
        except Exception as e_comp:
            print(f"[ae-bridge] Warning setting up compositor passes: {e_comp}", file=sys.stderr)

    return {
        "engine": scene.render.engine,
        "hardware": hw_info,
        "colorPath": color_dir,
        "resolution": [scene.render.resolution_x, scene.render.resolution_y],
        "fps": scene.render.fps,
        "frames": [scene.frame_start, scene.frame_end],
        "configuredPasses": configured_passes,
        "passPaths": pass_paths,
    }


def render_scene_sequence(start_frame=1, end_frame=90, on_progress=None):
    """Executes scene rendering frame-by-frame with progress reporting."""
    scene = bpy.context.scene
    total_frames = max(1, end_frame - start_frame + 1)
    rendered_frames = 0
    base_filepath = scene.render.filepath
    color_dir = os.path.dirname(base_filepath)

    for f in range(start_frame, end_frame + 1):
        scene.frame_set(f)
        scene.render.filepath = os.path.join(color_dir, f"frame_{f:04d}").replace("\\", "/")
        bpy.ops.render.render(write_still=True)
        rendered_frames += 1

        if on_progress:
            on_progress(rendered_frames, total_frames)
        else:
            print(f"AEB_PROGRESS {rendered_frames}/{total_frames}", flush=True)

    return rendered_frames
