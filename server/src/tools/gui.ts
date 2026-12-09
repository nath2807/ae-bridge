import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { getSharedGuiDriver } from "../gui/win32Driver.js";
import { toolSuccess, toolError } from "./schemas.js";

const normalizedRegionSchema = z
  .object({
    x1: z.number().min(0).max(1000).describe("Left edge in normalized [0..1000] AE window coordinates"),
    y1: z.number().min(0).max(1000).describe("Top edge in normalized [0..1000] AE window coordinates"),
    x2: z.number().min(0).max(1000).describe("Right edge in normalized [0..1000] AE window coordinates"),
    y2: z.number().min(0).max(1000).describe("Bottom edge in normalized [0..1000] AE window coordinates")
  })
  .describe("Optional normalized [0..1000] sub-region crop of the AE window");

export function registerGuiTools(server: McpServer): void {
  // 1. gui_focus_ae
  server.tool(
    "gui_focus_ae",
    "Locate and focus the active Adobe After Effects (AfterFX.exe) window, restoring it if minimized, and verify foreground process lock + Per-Monitor DPI v2 bounds before dispatching GUI actions.",
    {},
    async () => {
      try {
        const driver = getSharedGuiDriver();
        const result = await driver.focusAe();
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 2. gui_capture_ae_window
  server.tool(
    "gui_capture_ae_window",
    "Capture the live Adobe After Effects window (or active modal dialog) using DPI-aware DWM visible frame bounds, optionally cropping a sub-region and overlaying a normalized [0..1000] coordinate grid.",
    {
      region: normalizedRegionSchema.optional(),
      grid: z
        .boolean()
        .optional()
        .default(true)
        .describe("Overlay a normalized [0..1000] coordinate grid with global labels (default true)"),
      maxWidth: z
        .number()
        .int()
        .positive()
        .optional()
        .default(1280)
        .describe("Maximum image width in pixels (default 1280)"),
      activeDialogOnly: z
        .boolean()
        .optional()
        .default(false)
        .describe("Capture only the currently active AE modal dialog instead of the main AE frame")
    },
    async (params) => {
      try {
        const driver = getSharedGuiDriver();
        const capture = await driver.captureAeWindow({
          region: params.region,
          grid: params.grid,
          maxWidth: params.maxWidth,
          activeDialogOnly: params.activeDialogOnly
        });

        const { imageBase64, ...metadata } = capture;
        return {
          content: [
            {
              type: "image" as const,
              data: imageBase64,
              mimeType: "image/png"
            },
            {
              type: "text" as const,
              text: JSON.stringify(metadata, null, 2)
            }
          ]
        };
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 3. gui_mouse_action
  server.tool(
    "gui_mouse_action",
    "Dispatch a DPI-aware Win32 mouse event inside the locked AfterFX.exe window using normalized [0..1000] coordinates. Enforces AfterFX.exe foreground lock, window-bounds clamping, and (0,0)/Esc/Pause failsafes.",
    {
      action: z
        .enum(["move", "click", "doubleClick", "rightClick", "drag", "scroll"])
        .describe("Mouse operation to execute"),
      x: z.number().min(0).max(1000).describe("Target X coordinate in normalized [0..1000] AE window space"),
      y: z.number().min(0).max(1000).describe("Target Y coordinate in normalized [0..1000] AE window space"),
      toX: z
        .number()
        .min(0)
        .max(1000)
        .optional()
        .describe("Destination X coordinate in [0..1000] space (required for action='drag')"),
      toY: z
        .number()
        .min(0)
        .max(1000)
        .optional()
        .describe("Destination Y coordinate in [0..1000] space (required for action='drag')"),
      steps: z
        .number()
        .int()
        .min(4)
        .max(120)
        .optional()
        .default(20)
        .describe("Interpolation steps for smooth drags on sliders or Bezier handles (default 20)"),
      durationMs: z
        .number()
        .int()
        .min(40)
        .max(5000)
        .optional()
        .default(320)
        .describe("Total drag duration in milliseconds (default 320)"),
      scrollDelta: z
        .number()
        .int()
        .optional()
        .default(0)
        .describe("Wheel notches for action='scroll' (positive=up, negative=down)"),
      modifiers: z
        .array(z.enum(["Ctrl", "Shift", "Alt"]))
        .optional()
        .describe("Optional modifier keys held during the mouse action and guaranteed released afterwards"),
      useActiveDialogBounds: z
        .boolean()
        .optional()
        .default(false)
        .describe("Interpret [0..1000] coordinates relative to the active AE modal dialog instead of main window")
    },
    async (params) => {
      try {
        const driver = getSharedGuiDriver();
        const result = await driver.mouseAction(params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 4. gui_keyboard_action
  server.tool(
    "gui_keyboard_action",
    "Send hardware scan-code keyboard shortcuts, Unicode text input, or modifier hold/release events strictly to the focused AfterFX.exe window. Aborts immediately if focus leaves AfterFX.exe or a failsafe triggers.",
    {
      action: z
        .enum(["press", "type", "hold", "release"])
        .describe("'press' sends a key/chord (e.g. ['Ctrl','N']); 'type' enters Unicode text; 'hold'/'release' toggles modifiers"),
      keys: z
        .array(z.string().min(1))
        .optional()
        .describe("Key names or chord sequence (e.g. ['Ctrl', 'N'], ['Ctrl', 'Y'], ['P'], ['T'], ['F9'], ['Space'], ['Enter'])"),
      text: z.string().optional().describe("Text to type when action='type'"),
      delayMs: z
        .number()
        .int()
        .min(0)
        .max(200)
        .optional()
        .default(14)
        .describe("Per-character delay in milliseconds when action='type' (default 14)")
    },
    async (params) => {
      try {
        const driver = getSharedGuiDriver();
        const result = await driver.keyboardAction(params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 5. gui_reset_failsafe
  server.tool(
    "gui_reset_failsafe",
    "Inspect or clear a tripped GUI Operator safety failsafe (after moving cursor away from screen corner (0,0)).",
    {},
    async () => {
      try {
        const driver = getSharedGuiDriver();
        const result = await driver.resetFailsafe();
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );
}
