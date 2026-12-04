# SPDX-License-Identifier: GPL-3.0-or-later
"""
Unit tests for Blender bridge Python modules using a lightweight bpy stub.
Runs without requiring a local Blender executable installation.
"""

import sys
import unittest
from pathlib import Path
from types import ModuleType
from unittest.mock import MagicMock

# Ensure blender directory is in Python module search path
blender_dir = Path(__file__).resolve().parent.parent
if str(blender_dir) not in sys.path:
    sys.path.insert(0, str(blender_dir))


class BpyStubFactory:
    """Creates a mock bpy module and injects it into sys.modules."""

    @staticmethod
    def create_and_install():
        mock_bpy = ModuleType("bpy")
        mock_bpy.app = MagicMock()
        mock_bpy.app.version = (4, 2, 0)
        mock_bpy.app.version_string = "4.2.0"

        # Mock types
        mock_bpy.types = MagicMock()
        engine_prop = MagicMock()
        item1 = MagicMock()
        item1.identifier = "BLENDER_EEVEE_NEXT"
        item2 = MagicMock()
        item2.identifier = "CYCLES"
        engine_prop.enum_items = [item1, item2]

        mock_bpy.types.RenderSettings.bl_rna.properties = {"engine": engine_prop}

        # Mock data and context
        mock_bpy.data = MagicMock()
        mock_bpy.context = MagicMock()
        mock_bpy.ops = MagicMock()

        sys.modules["bpy"] = mock_bpy
        return mock_bpy


# Install mock bpy before importing blender modules
mock_bpy = BpyStubFactory.create_and_install()

# Import compat module
import compat


class TestBlenderCompatLayer(unittest.TestCase):
    def setUp(self):
        mock_bpy.app.version = (4, 2, 0)
        mock_bpy.app.version_string = "4.2.0"

    def test_version_check_passes_for_supported_versions(self):
        mock_bpy.app.version = (4, 2, 0)
        info = compat.check_version(min_version=(4, 2, 0))
        self.assertEqual(info["major"], 4)
        self.assertEqual(info["minor"], 2)

    def test_version_check_passes_for_blender_5(self):
        mock_bpy.app.version = (5, 0, 0)
        mock_bpy.app.version_string = "5.0.0"
        info = compat.check_version(min_version=(4, 2, 0))
        self.assertEqual(info["major"], 5)

    def test_version_check_fails_for_outdated_versions(self):
        mock_bpy.app.version = (3, 6, 0)
        mock_bpy.app.version_string = "3.6.0"
        with self.assertRaises(RuntimeError) as ctx:
            compat.check_version(min_version=(4, 2, 0))
        self.assertIn("below minimum supported version", str(ctx.exception))

    def test_eevee_engine_identifier_detection(self):
        engine_id = compat.get_eevee_engine_id()
        self.assertIn(engine_id, ["BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"])

    def test_principled_bsdf_socket_fallback(self):
        node = MagicMock()
        socket_base_color = MagicMock()
        socket_base_color.name = "Base Color"
        node.inputs = {"Base Color": socket_base_color}

        sock = compat.get_principled_bsdf_socket(node, "Base Color")
        self.assertIsNotNone(sock)
        self.assertEqual(sock.name, "Base Color")

    def test_principled_bsdf_socket_fallback_alias(self):
        node = MagicMock()
        socket_color = MagicMock()
        socket_color.name = "Color"
        node.inputs = {"Color": socket_color}

        # Querying "Base Color" should resolve alias "Color" via SOCKET_FALLBACKS
        sock = compat.get_principled_bsdf_socket(node, "Base Color")
        self.assertIsNotNone(sock)
        self.assertEqual(sock.name, "Color")


class TestBlenderMultiPassRender(unittest.TestCase):
    def test_configure_multipass_compositor_outputs(self):
        import tempfile
        import render

        with tempfile.TemporaryDirectory() as tmpdir:
            scene = MagicMock()
            view_layer = MagicMock()
            scene.view_layers = [view_layer]

            rl_node = MagicMock()
            rl_node.outputs = {
                "Image": MagicMock(),
                "Depth": MagicMock(),
                "Mist": MagicMock(),
                "Shadow Catcher": MagicMock(),
                "Vector": MagicMock(),
                "CryptoObject00": MagicMock(),
            }

            created_nodes = []

            def make_node(node_type):
                if node_type == "CompositorNodeRLayers":
                    return rl_node
                n = MagicMock()
                n.node_type = node_type
                n.inputs = {
                    "Image": MagicMock(),
                    "Value": MagicMock(),
                    "From Min": MagicMock(),
                    "From Max": MagicMock(),
                    "To Min": MagicMock(),
                    "To Max": MagicMock(),
                    0: MagicMock(),
                }
                n.outputs = {"Value": MagicMock()}
                n.file_slots = [MagicMock()]
                created_nodes.append(n)
                return n

            scene.node_tree.nodes.new.side_effect = make_node
            mock_bpy.context.scene = scene

            result = render.configure_render_settings(
                engine="cycles",
                quality="preview",
                resolution=(1280, 720),
                fps=30,
                start_frame=1,
                end_frame=10,
                passes=["depth", "mist", "shadow", "vector", "cryptomatte"],
                output_dir=tmpdir,
            )

            self.assertEqual(
                set(result["configuredPasses"]),
                {"depth", "mist", "shadow", "vector", "cryptomatte"},
            )
            self.assertTrue(view_layer.use_pass_z)
            self.assertTrue(view_layer.use_pass_mist)
            self.assertTrue(view_layer.use_pass_shadow_catcher)
            self.assertTrue(view_layer.use_pass_vector)
            self.assertTrue(view_layer.use_pass_cryptomatte_object)

            file_outs = [n for n in created_nodes if n.node_type == "CompositorNodeOutputFile"]
            self.assertEqual(len(file_outs), 5)
            formats = [n.format.file_format for n in file_outs]
            self.assertEqual(formats.count("PNG"), 3)
            self.assertEqual(formats.count("OPEN_EXR"), 2)


if __name__ == "__main__":
    unittest.main()
