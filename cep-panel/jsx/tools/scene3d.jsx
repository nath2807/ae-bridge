// 3D Scene, Renderers, Extrusions, and Materials tools for AE Bridge

(function () {
    if (!$.global.aeBridge) {
        throw new Error("aeBridge not initialized before loading scene3d.jsx");
    }

    var RENDERER_MAP = {
        "classic": "ADBE Advanced 3d",
        "advanced": "ADBE Calder",
        "cinema4d": "ADBE Ernst"
    };

    function ensureExtrusionRenderer(comp) {
        if (!comp) return;
        try {
            var current = comp.renderer;
            if (current === "ADBE Standard 3d" || current === "ADBE Advanced 3d") {
                var avail = comp.renderers;
                var foundCalder = false;
                for (var r = 0; r < avail.length; r++) {
                    if (avail[r] === "ADBE Calder") {
                        foundCalder = true;
                        break;
                    }
                }
                if (foundCalder) {
                    comp.renderer = "ADBE Calder";
                } else {
                    for (var c = 0; c < avail.length; c++) {
                        if (avail[c] === "ADBE Ernst") {
                            comp.renderer = "ADBE Ernst";
                            break;
                        }
                    }
                }
            }
        } catch (e) {}
    }

    function set3dRenderer(params) {
        return withUndo("Set 3D Renderer", function () {
            if (!params || !params.renderer) {
                throw new Error("renderer parameter is required ('classic', 'advanced', or 'cinema4d').");
            }
            var comp = findComp(params.compRef);
            var req = String(params.renderer).toLowerCase();
            var targetMatch = RENDERER_MAP[req] || params.renderer;

            var avail = comp.renderers;
            var isAvail = false;
            for (var i = 0; i < avail.length; i++) {
                if (avail[i] === targetMatch) {
                    isAvail = true;
                    break;
                }
            }

            if (!isAvail) {
                throw new Error("Renderer '" + targetMatch + "' is not supported in this version of After Effects. Available renderers: " + avail.join(", "));
            }

            comp.renderer = targetMatch;

            return {
                compName: comp.name,
                renderer: comp.renderer,
                availableRenderers: avail
            };
        });
    }

    function make3d(params) {
        return withUndo("Make Layers 3D", function () {
            if (!params || !params.layerRefs || !(params.layerRefs instanceof Array) || params.layerRefs.length === 0) {
                throw new Error("layerRefs array is required for make3d.");
            }
            var comp = findComp(params.compRef);
            var enabled = params.enabled !== false;
            var updated = [];

            for (var i = 0; i < params.layerRefs.length; i++) {
                var layer = findLayer(comp, params.layerRefs[i]);
                try {
                    layer.threeDLayer = enabled;
                    updated.push({
                        index: layer.index,
                        name: layer.name,
                        threeD: layer.threeDLayer
                    });
                } catch (e) {
                    throw new Error("Layer '" + layer.name + "' cannot be made 3D: " + e.message);
                }
            }

            return {
                compName: comp.name,
                enabled: enabled,
                count: updated.length,
                layers: updated
            };
        });
    }

    function setExtrusion(params) {
        return withUndo("Set 3D Extrusion", function () {
            if (!params || !params.layerRef) {
                throw new Error("layerRef is required for setExtrusion.");
            }
            if (params.depth === undefined) {
                throw new Error("depth is required for setExtrusion.");
            }
            var comp = findComp(params.compRef);
            var layer = findLayer(comp, params.layerRef);

            // Ensure layer is 3D
            layer.threeDLayer = true;

            // Auto-switch comp renderer if on Classic 3D
            ensureExtrusionRenderer(comp);

            var geomGroup = layer.property("ADBE Extrsn Options Group") || layer.property("Geometry Options");
            if (!geomGroup) {
                throw new Error("Layer '" + layer.name + "' has no 3D Geometry Options. Ensure it is a Text or Shape layer in an Advanced 3D or Cinema 4D comp.");
            }

            var applied = {};
            var dVal = Number(params.depth);

            // Extrusion depth
            try {
                var depthProp = geomGroup.property("ADBE Extrsn Depth") || geomGroup.property("Extrusion Depth");
                if (depthProp) {
                    depthProp.setValue(dVal);
                    applied.depth = dVal;
                }
            } catch (eDepth) {
                throw new Error("Failed to set 'ADBE Extrsn Depth': " + eDepth.message);
            }

            // Bevel Style
            if (params.bevelStyle) {
                var bStyleMap = { "none": 1, "angular": 2, "concave": 3, "convex": 4 };
                var bKey = String(params.bevelStyle).toLowerCase();
                if (bStyleMap.hasOwnProperty(bKey)) {
                    try {
                        var bProp = geomGroup.property("ADBE Bevel Styles") || geomGroup.property("Bevel Style");
                        if (bProp) {
                            bProp.setValue(bStyleMap[bKey]);
                            applied.bevelStyle = params.bevelStyle;
                        }
                    } catch (eBevel) {}
                }
            }

            // Bevel Depth
            if (params.bevelDepth !== undefined) {
                try {
                    var bdProp = geomGroup.property("ADBE Bevel Depth") || geomGroup.property("Bevel Depth");
                    if (bdProp) {
                        bdProp.setValue(Number(params.bevelDepth));
                        applied.bevelDepth = Number(params.bevelDepth);
                    }
                } catch (eBd) {}
            }

            // Hole Bevel Depth
            if (params.holeBevelDepth !== undefined) {
                try {
                    var hbdProp = geomGroup.property("ADBE Hole Bevel Depth") || geomGroup.property("Hole Bevel Depth");
                    if (hbdProp) {
                        hbdProp.setValue(Number(params.holeBevelDepth));
                        applied.holeBevelDepth = Number(params.holeBevelDepth);
                    }
                } catch (eHbd) {}
            }

            return {
                layerName: layer.name,
                compRenderer: comp.renderer,
                extrusion: applied
            };
        });
    }

    function setMaterial(params) {
        return withUndo("Set 3D Material Options", function () {
            if (!params || !params.layerRef) {
                throw new Error("layerRef is required for setMaterial.");
            }
            var comp = findComp(params.compRef);
            var layer = findLayer(comp, params.layerRef);

            layer.threeDLayer = true;

            var matGroup = layer.property("ADBE Material Options Group") || layer.property("Material Options");
            if (!matGroup) {
                throw new Error("Layer '" + layer.name + "' has no 3D Material Options Group.");
            }

            var applied = {};

            function setMatProp(matchNames, displayNames, val, keyName) {
                for (var m = 0; m < matchNames.length; m++) {
                    try {
                        var p = matGroup.property(matchNames[m]);
                        if (p) {
                            p.setValue(val);
                            applied[keyName] = val;
                            return;
                        }
                    } catch (e) {}
                }
                for (var d = 0; d < displayNames.length; d++) {
                    try {
                        var p2 = matGroup.property(displayNames[d]);
                        if (p2) {
                            p2.setValue(val);
                            applied[keyName] = val;
                            return;
                        }
                    } catch (e2) {}
                }
            }

            if (params.castsShadows !== undefined) {
                var csVal = (params.castsShadows === true ? 1 : (params.castsShadows === false ? 0 : Number(params.castsShadows)));
                setMatProp(["ADBE Casts Shadows"], ["Casts Shadows"], csVal, "castsShadows");
            }
            if (params.acceptsShadows !== undefined) {
                var asVal = params.acceptsShadows ? 1 : 0;
                setMatProp(["ADBE Accepts Shadows"], ["Accepts Shadows"], asVal, "acceptsShadows");
            }
            if (params.acceptsLights !== undefined) {
                var alVal = params.acceptsLights ? 1 : 0;
                setMatProp(["ADBE Accepts Lights"], ["Accepts Lights"], alVal, "acceptsLights");
            }
            if (params.ambient !== undefined) {
                setMatProp(["ADBE Ambient Coefficient"], ["Ambient"], Number(params.ambient), "ambient");
            }
            if (params.diffuse !== undefined) {
                setMatProp(["ADBE Diffuse Coefficient"], ["Diffuse"], Number(params.diffuse), "diffuse");
            }
            if (params.specular !== undefined) {
                setMatProp(["ADBE Specular Coefficient"], ["Specular Intensity", "Specular"], Number(params.specular), "specular");
            }
            if (params.shininess !== undefined) {
                setMatProp(["ADBE Shininess Coefficient"], ["Specular Shininess", "Shininess"], Number(params.shininess), "shininess");
            }
            if (params.metal !== undefined) {
                setMatProp(["ADBE Metal Coefficient"], ["Metal"], Number(params.metal), "metal");
            }
            if (params.reflection !== undefined) {
                setMatProp(["ADBE Reflection Coefficient", "ADBE Reflection Intensity"], ["Reflection Intensity", "Reflection"], Number(params.reflection), "reflection");
            }

            return {
                layerName: layer.name,
                materialOptions: applied
            };
        });
    }

    function import3dModel(params) {
        return withUndo("Import 3D Model", function () {
            if (!params || !params.path) {
                throw new Error("path is required for import3dModel.");
            }
            if (!app.project) {
                throw new Error("No active After Effects project found.");
            }

            var clean = cleanPath(params.path);
            var f = new File(clean);
            if (!f.exists) {
                throw new Error("3D model file does not exist: '" + clean + "'.");
            }

            var ext = f.name.split(".").pop().toLowerCase();
            if (ext !== "glb" && ext !== "gltf" && ext !== "obj") {
                throw new Error("Unsupported 3D model format (." + ext + "). Supported formats in After Effects 2024+: .glb, .gltf, .obj");
            }

            var io = new ImportOptions(f);
            var item = app.project.importFile(io);

            var addedLayer = null;
            if (params.compRef || app.project.activeItem) {
                try {
                    var comp = findComp(params.compRef);
                    ensureExtrusionRenderer(comp);
                    addedLayer = comp.layers.add(item);
                    addedLayer.threeDLayer = true;

                    var tr = addedLayer.property("ADBE Transform Group");
                    if (params.position && params.position instanceof Array) {
                        tr.property("ADBE Position").setValue(params.position);
                    }
                    if (params.scale && params.scale instanceof Array) {
                        tr.property("ADBE Scale").setValue(params.scale);
                    }
                } catch (eComp) {}
            }

            return {
                itemId: item.id,
                itemName: item.name,
                file: f.fsName,
                layerName: addedLayer ? addedLayer.name : null
            };
        });
    }

    function create3dPrimitive(params) {
        return withUndo("Create 3D Primitive", function () {
            if (!params || !params.type) {
                throw new Error("type is required for create3dPrimitive ('box', 'cylinder', 'plane', 'ring').");
            }
            var comp = findComp(params.compRef);
            ensureExtrusionRenderer(comp);

            var type = String(params.type).toLowerCase();
            var size = (params.size instanceof Array && params.size.length >= 2) ? params.size : [200, 200, 100];
            var w = Number(size[0]);
            var h = Number(size[1]);
            var d = size.length >= 3 ? Number(size[2]) : 50;
            var col = params.color ? toColor(params.color) : [0.8, 0.8, 0.85];
            var layerName = params.name ? String(params.name) : ("3D " + type.charAt(0).toUpperCase() + type.slice(1));

            var shapeLayer = comp.layers.addShape();
            shapeLayer.name = layerName;
            shapeLayer.threeDLayer = true;

            var root = shapeLayer.property("ADBE Root Vectors Group").addProperty("ADBE Vector Group").property("ADBE Vectors Group");

            if (type === "box" || type === "plane") {
                var rect = root.addProperty("ADBE Vector Shape - Rect");
                rect.property("ADBE Vector Rect Size").setValue([w, h]);
            } else if (type === "cylinder") {
                var ellipse = root.addProperty("ADBE Vector Shape - Ellipse");
                ellipse.property("ADBE Vector Ellipse Size").setValue([w, h]);
            } else if (type === "ring") {
                var outer = root.addProperty("ADBE Vector Shape - Ellipse");
                outer.property("ADBE Vector Ellipse Size").setValue([w, h]);
                var stroke = root.addProperty("ADBE Vector Graphic - Stroke");
                stroke.property("ADBE Vector Stroke Color").setValue(col);
                stroke.property("ADBE Vector Stroke Width").setValue(Math.min(w, h) * 0.2);
            }

            if (type !== "ring") {
                var fill = root.addProperty("ADBE Vector Graphic - Fill");
                fill.property("ADBE Vector Fill Color").setValue(col);
            }

            // Position at center of comp
            var tr = shapeLayer.property("ADBE Transform Group");
            tr.property("ADBE Position").setValue([comp.width / 2, comp.height / 2, 0]);

            // Apply extrusion depth if box/cylinder/ring
            if (type !== "plane" && d > 0) {
                try {
                    var geom = shapeLayer.property("ADBE Extrsn Options Group") || shapeLayer.property("Geometry Options");
                    if (geom) {
                        var dProp = geom.property("ADBE Extrsn Depth") || geom.property("Extrusion Depth");
                        if (dProp) dProp.setValue(d);
                    }
                } catch (eExt) {}
            }

            return {
                compName: comp.name,
                layerIndex: shapeLayer.index,
                layerName: shapeLayer.name,
                primitiveType: type,
                dimensions: [w, h, d],
                color: col
            };
        });
    }

    function arrange3d(params) {
        return withUndo("Arrange 3D Layers", function () {
            if (!params || !params.layerRefs || !(params.layerRefs instanceof Array) || params.layerRefs.length === 0) {
                throw new Error("layerRefs array is required for arrange3d.");
            }
            var comp = findComp(params.compRef);
            var pattern = params.pattern ? String(params.pattern).toLowerCase() : "depthstack";
            var spacing = params.spacing !== undefined ? Number(params.spacing) : 200;
            var radius = params.radius !== undefined ? Number(params.radius) : 500;

            var cX = comp.width / 2;
            var cY = comp.height / 2;
            var numLayers = params.layerRefs.length;
            var arranged = [];

            for (var i = 0; i < numLayers; i++) {
                var layer = findLayer(comp, params.layerRefs[i]);
                layer.threeDLayer = true;
                var tr = layer.property("ADBE Transform Group");
                var posProp = tr.property("ADBE Position");

                var posX = cX;
                var posY = cY;
                var posZ = 0;

                if (pattern === "depthstack") {
                    posZ = i * spacing;
                } else if (pattern === "circle") {
                    var angle = (i / numLayers) * (Math.PI * 2);
                    posX = cX + Math.sin(angle) * radius;
                    posZ = Math.cos(angle) * radius;
                } else if (pattern === "spiral") {
                    var theta = i * 0.7;
                    var rCur = radius * (i / numLayers + 0.2);
                    posX = cX + Math.sin(theta) * rCur;
                    posZ = Math.cos(theta) * rCur;
                    posY = cY + (i - numLayers / 2) * (spacing * 0.5);
                } else if (pattern === "helix") {
                    var hAngle = (i / numLayers) * (Math.PI * 4);
                    posX = cX + Math.sin(hAngle) * radius;
                    posZ = Math.cos(hAngle) * radius;
                    posY = cY + (i - numLayers / 2) * spacing;
                } else if (pattern === "grid") {
                    var cols = Math.ceil(Math.sqrt(numLayers));
                    var row = Math.floor(i / cols);
                    var col = i % cols;
                    posX = cX + (col - (cols - 1) / 2) * spacing;
                    posY = cY + (row - (cols - 1) / 2) * spacing;
                } else if (pattern === "random") {
                    posX = cX + (Math.random() - 0.5) * spacing * 3;
                    posY = cY + (Math.random() - 0.5) * spacing * 2;
                    posZ = (Math.random() - 0.5) * spacing * 4;
                }

                posProp.setValue([posX, posY, posZ]);
                arranged.push({
                    name: layer.name,
                    position: [Math.round(posX), Math.round(posY), Math.round(posZ)]
                });
            }

            return {
                pattern: pattern,
                count: arranged.length,
                layers: arranged
            };
        });
    }

    var BEVEL_STYLE_TO_INDEX = {
        "none": 1,
        "angular": 2,
        "concave": 3,
        "convex": 4
    };

    var BEVEL_INDEX_TO_STYLE = {
        1: "none",
        2: "angular",
        3: "concave",
        4: "convex"
    };

    function findPropInGroup(group, names) {
        if (!group || typeof group.property !== "function") return null;
        for (var i = 0; i < names.length; i++) {
            try {
                var p = group.property(names[i]);
                if (p) return p;
            } catch (e) {}
        }
        return null;
    }

    function set3dGeometry(params) {
        return withUndo("AE Bridge: ae_set_3d_geometry", function () {
            if (!params || !params.layerRef) {
                throw new Error("layerRef is required for ae_set_3d_geometry.");
            }

            var hasPlaneReq = (params.curvature !== undefined || params.subdivision !== undefined);
            var hasExtrusionReq = (
                params.extrusionDepth !== undefined ||
                params.bevelStyle !== undefined ||
                params.bevelDepth !== undefined ||
                params.holeBevelDepth !== undefined
            );

            if (!hasPlaneReq && !hasExtrusionReq) {
                throw new Error("At least one geometry option (curvature, subdivision, extrusionDepth, bevelStyle, bevelDepth, holeBevelDepth) must be provided.");
            }

            var comp = findComp(params.compRef);
            var layer = findLayer(comp, params.layerRef);

            if (layer instanceof CameraLayer || layer instanceof LightLayer) {
                throw new Error("Layer '" + layer.name + "' is a camera or light and does not support 3D geometry options.");
            }

            if (!layer.threeDLayer) {
                throw new Error("Layer '" + layer.name + "' is not a 3D layer. Enable 3D first with ae_make_3d.");
            }

            var currentRenderer = (typeof comp.renderer !== "undefined" && comp.renderer !== null) ? String(comp.renderer) : "unknown";
            if (currentRenderer === "ADBE Standard 3d") {
                throw new Error("Composition '" + comp.name + "' uses Classic 3D ('ADBE Standard 3d'), which does not expose 3D Geometry Options. Switch the comp renderer to Cinema 4D ('cinema4d') or Advanced 3D ('advanced') using ae_set_3d_renderer first.");
            }

            var planeGroup = null;
            var extrusionGroup = null;
            try { planeGroup = layer.property("ADBE Plane Options Group"); } catch (ePg) { planeGroup = null; }
            try {
                extrusionGroup = layer.property("ADBE Extrsn Options Group") || layer.property("ADBE Extrsn Opts Group");
            } catch (eEg) {
                extrusionGroup = null;
            }

            if (!planeGroup && !extrusionGroup) {
                var fallbackGeom = null;
                try { fallbackGeom = layer.property("Geometry Options"); } catch (eFg) { fallbackGeom = null; }
                if (fallbackGeom) {
                    var fgMatch = fallbackGeom.matchName ? String(fallbackGeom.matchName) : "";
                    if (fgMatch === "ADBE Plane Options Group" || findPropInGroup(fallbackGeom, ["ADBE Plane Curvature", "ADBE Plane Subdivision"])) {
                        planeGroup = fallbackGeom;
                    } else if (fgMatch === "ADBE Extrsn Options Group" || fgMatch === "ADBE Extrsn Opts Group" || findPropInGroup(fallbackGeom, ["ADBE Extrsn Depth", "ADBE Bevel Styles", "ADBE Bevel Depth"])) {
                        extrusionGroup = fallbackGeom;
                    }
                }
            }

            if (!planeGroup && !extrusionGroup) {
                throw new Error("Layer '" + layer.name + "' does not expose 3D Geometry Options under the current comp renderer ('" + currentRenderer + "'). Geometry options require a supported 3D renderer (Cinema 4D or Advanced 3D) and a compatible 3D layer.");
            }

            function requireWritableProp(group, names, optName, groupLabel) {
                if (!group) {
                    throw new Error("Layer '" + layer.name + "' under renderer '" + currentRenderer + "' does not expose " + groupLabel + " (required for '" + optName + "').");
                }
                var prop = findPropInGroup(group, names);
                if (!prop) {
                    throw new Error("Property '" + names[0] + "' (" + optName + ") is not exposed on layer '" + layer.name + "' under renderer '" + currentRenderer + "'.");
                }
                if (prop.hidden === true || prop.canSetValue === false) {
                    throw new Error("Property '" + names[0] + "' (" + optName + ") is unavailable or read-only on layer '" + layer.name + "' under renderer '" + currentRenderer + "'.");
                }
                return prop;
            }

            // Phase 1: Validate all requested properties before mutating any value
            var pendingWrites = [];

            if (params.curvature !== undefined) {
                var curvProp = requireWritableProp(planeGroup, ["ADBE Plane Curvature", "Curvature"], "curvature", "ADBE Plane Options Group");
                var curvVal = Number(params.curvature);
                pendingWrites.push({ prop: curvProp, matchLabel: "ADBE Plane Curvature", key: "curvature", writeVal: curvVal, reportVal: curvVal });
            }

            if (params.subdivision !== undefined) {
                var subProp = requireWritableProp(planeGroup, ["ADBE Plane Subdivision", "Segments"], "subdivision", "ADBE Plane Options Group");
                var subVal = Math.round(Number(params.subdivision));
                pendingWrites.push({ prop: subProp, matchLabel: "ADBE Plane Subdivision", key: "subdivision", writeVal: subVal, reportVal: subVal });
            }

            if (params.extrusionDepth !== undefined) {
                var extDepthProp = requireWritableProp(extrusionGroup, ["ADBE Extrsn Depth", "Extrusion Depth"], "extrusionDepth", "ADBE Extrsn Options Group / ADBE Extrsn Opts Group");
                var extDepthVal = Number(params.extrusionDepth);
                pendingWrites.push({ prop: extDepthProp, matchLabel: "ADBE Extrsn Depth", key: "extrusionDepth", writeVal: extDepthVal, reportVal: extDepthVal });
            }

            if (params.bevelStyle !== undefined) {
                var bsKey = String(params.bevelStyle).toLowerCase();
                if (!BEVEL_STYLE_TO_INDEX.hasOwnProperty(bsKey)) {
                    throw new Error("Invalid bevelStyle '" + params.bevelStyle + "'. Valid values: none, angular, concave, convex.");
                }
                var bsProp = requireWritableProp(extrusionGroup, ["ADBE Bevel Styles", "Bevel Style"], "bevelStyle", "ADBE Extrsn Options Group / ADBE Extrsn Opts Group");
                pendingWrites.push({ prop: bsProp, matchLabel: "ADBE Bevel Styles", key: "bevelStyle", writeVal: BEVEL_STYLE_TO_INDEX[bsKey], reportVal: bsKey });
            }

            if (params.bevelDepth !== undefined) {
                var bdProp = requireWritableProp(extrusionGroup, ["ADBE Bevel Depth", "Bevel Depth"], "bevelDepth", "ADBE Extrsn Options Group / ADBE Extrsn Opts Group");
                var bdVal = Number(params.bevelDepth);
                pendingWrites.push({ prop: bdProp, matchLabel: "ADBE Bevel Depth", key: "bevelDepth", writeVal: bdVal, reportVal: bdVal });
            }

            if (params.holeBevelDepth !== undefined) {
                var hbdProp = requireWritableProp(extrusionGroup, ["ADBE Hole Bevel Depth", "Hole Bevel Depth"], "holeBevelDepth", "ADBE Extrsn Options Group / ADBE Extrsn Opts Group");
                var hbdVal = Number(params.holeBevelDepth);
                pendingWrites.push({ prop: hbdProp, matchLabel: "ADBE Hole Bevel Depth", key: "holeBevelDepth", writeVal: hbdVal, reportVal: hbdVal });
            }

            // Phase 2: Apply validated mutations
            var updated = {};
            for (var pw = 0; pw < pendingWrites.length; pw++) {
                var w = pendingWrites[pw];
                try {
                    w.prop.setValue(w.writeVal);
                } catch (eWrite) {
                    throw new Error("Failed to set '" + w.matchLabel + "': " + (eWrite.message || eWrite));
                }
                updated[w.key] = w.reportVal;
            }

            // Read back resulting geometry values
            var planeOptions = null;
            if (planeGroup) {
                var pCurv = findPropInGroup(planeGroup, ["ADBE Plane Curvature", "Curvature"]);
                var pSub = findPropInGroup(planeGroup, ["ADBE Plane Subdivision", "Segments"]);
                planeOptions = {
                    curvature: pCurv ? pCurv.value : null,
                    subdivision: pSub ? pSub.value : null
                };
            }

            var extrusionOptions = null;
            if (extrusionGroup) {
                var pDepth = findPropInGroup(extrusionGroup, ["ADBE Extrsn Depth", "Extrusion Depth"]);
                var pBevelStyle = findPropInGroup(extrusionGroup, ["ADBE Bevel Styles", "Bevel Style"]);
                var pBevelDepth = findPropInGroup(extrusionGroup, ["ADBE Bevel Depth", "Bevel Depth"]);
                var pHoleBevel = findPropInGroup(extrusionGroup, ["ADBE Hole Bevel Depth", "Hole Bevel Depth"]);
                var rawBs = pBevelStyle ? pBevelStyle.value : null;
                extrusionOptions = {
                    extrusionDepth: pDepth ? pDepth.value : null,
                    bevelStyle: (rawBs !== null && BEVEL_INDEX_TO_STYLE.hasOwnProperty(rawBs)) ? BEVEL_INDEX_TO_STYLE[rawBs] : rawBs,
                    bevelDepth: pBevelDepth ? pBevelDepth.value : null,
                    holeBevelDepth: pHoleBevel ? pHoleBevel.value : null
                };
            }

            var groupNames = [];
            if (planeGroup) groupNames.push(planeGroup.matchName || "ADBE Plane Options Group");
            if (extrusionGroup) groupNames.push(extrusionGroup.matchName || "ADBE Extrsn Options Group");

            return {
                compId: comp.id,
                compName: comp.name,
                compRenderer: currentRenderer,
                layerIndex: layer.index,
                layerName: layer.name,
                geometryGroups: groupNames,
                updated: updated,
                planeOptions: planeOptions,
                extrusionOptions: extrusionOptions
            };
        });
    }

    function createParallaxScene(params) {
        return withUndo("AE Bridge: ae_create_parallax_scene", function () {
            var p = params || {};
            var comp = findComp(p.compRef);
            var targetLayers = [];

            if (p.layerRefs && p.layerRefs instanceof Array && p.layerRefs.length > 0) {
                for (var r = 0; r < p.layerRefs.length; r++) {
                    targetLayers.push(findLayer(comp, p.layerRefs[r]));
                }
            } else {
                for (var i = 1; i <= comp.numLayers; i++) {
                    var lyr = comp.layer(i);
                    if (!lyr || !lyr.enabled) continue;
                    if (lyr instanceof CameraLayer || lyr instanceof LightLayer) continue;
                    if (lyr.nullLayer || lyr.adjustmentLayer) continue;
                    targetLayers.push(lyr);
                }
            }

            if (targetLayers.length < 2) {
                throw new Error("ae_create_parallax_scene requires at least 2 layers (ordered foreground to background). Found " + targetLayers.length + ".");
            }

            var focalMap = { "35mm": 35, "50mm": 50, "85mm": 85 };
            var presetKey = p.cameraPreset ? String(p.cameraPreset).toLowerCase() : "50mm";
            var focalMm = focalMap.hasOwnProperty(presetKey) ? focalMap[presetKey] : 50;
            var zoom = (comp.width * focalMm) / 36.0;
            var cx = comp.width / 2;
            var cy = comp.height / 2;

            var zNear = (p.zNear !== undefined) ? Number(p.zNear) : -220;
            var zFar = (p.zFar !== undefined) ? Number(p.zFar) : 880;
            // Keep nearest layer safely in front of camera at z = -zoom
            if (zoom + zNear < 120) {
                zNear = 120 - zoom;
            }

            var placements = [];
            var n = targetLayers.length;
            for (var idx = 0; idx < n; idx++) {
                var layer = targetLayers[idx];
                var frac = (n > 1) ? (idx / (n - 1)) : 0;
                var zDepth = zNear + (zFar - zNear) * frac;
                var scaleFactor = (zoom + zDepth) / zoom;

                try { layer.threeDLayer = true; } catch (e3d) {}

                var tr = layer.property("ADBE Transform Group");
                var posProp = tr ? tr.property("ADBE Position") : null;
                var scProp = tr ? tr.property("ADBE Scale") : null;

                var oldPos = posProp ? posProp.value : [cx, cy, 0];
                var newPosX = cx + (oldPos[0] - cx) * scaleFactor;
                var newPosY = cy + (oldPos[1] - cy) * scaleFactor;
                var newPos = [
                    Math.round(newPosX * 100) / 100,
                    Math.round(newPosY * 100) / 100,
                    Math.round(zDepth * 100) / 100
                ];
                if (posProp) posProp.setValue(newPos);

                var newScale = null;
                if (scProp) {
                    var oldSc = scProp.value;
                    newScale = [
                        Math.round(oldSc[0] * scaleFactor * 100) / 100,
                        Math.round(oldSc[1] * scaleFactor * 100) / 100,
                        Math.round(((oldSc.length >= 3 ? oldSc[2] : oldSc[0]) * scaleFactor) * 100) / 100
                    ];
                    scProp.setValue(newScale);
                }

                placements.push({
                    layerIndex: layer.index,
                    layerName: layer.name,
                    zDepth: newPos[2],
                    scaleFactor: Math.round(scaleFactor * 1000) / 1000,
                    position: newPos,
                    scale: newScale
                });
            }

            // Create Parallax Camera at exact optical frustum origin [cx, cy, -zoom]
            var camName = p.cameraName ? String(p.cameraName) : "Parallax Camera";
            var cam = comp.layers.addCamera(camName, [cx, cy]);
            var camOpts = cam.property("ADBE Camera Options Group");
            if (camOpts) {
                try { camOpts.property("ADBE Camera Zoom").setValue(zoom); } catch (eZ) {}
                var focusDepth = zoom + (zNear + zFar) * 0.35;
                try { camOpts.property("ADBE Camera Focus Distance").setValue(focusDepth); } catch (eFd) {}
                if (p.enableDof === true) {
                    try { camOpts.property("ADBE Camera Depth of Field").setValue(1); } catch (eDof) {}
                    try { camOpts.property("ADBE Camera Aperture").setValue(p.aperture !== undefined ? Number(p.aperture) : 120); } catch (eAp) {}
                }
            }

            var camTr = cam.property("ADBE Transform Group");
            var camPos = camTr.property("ADBE Position");
            var camPoi = camTr.property("ADBE Point of Interest");
            var startPos = [cx, cy, -zoom];
            var poiTarget = [cx, cy, (zNear + zFar) * 0.25];
            if (camPoi) {
                try { camPoi.setValue(poiTarget); } catch (ePoi) {}
            }

            var startTime = (p.startTime !== undefined) ? Number(p.startTime) : 0;
            var dur = (p.duration !== undefined && Number(p.duration) > 0)
                ? Number(p.duration)
                : Math.max(1.0, comp.duration - startTime);
            var endTime = startTime + dur;
            var intensity = (p.moveIntensity !== undefined) ? Number(p.moveIntensity) : 1.0;
            var move = p.cameraMove ? String(p.cameraMove) : "pushIn";
            var endPos = [cx, cy, -zoom];

            if (move === "pushIn") {
                endPos = [cx, cy, -zoom + (220 * intensity)];
            } else if (move === "pullOut") {
                endPos = [cx, cy, -zoom - (220 * intensity)];
            } else if (move === "panRight") {
                startPos = [cx - (130 * intensity), cy, -zoom];
                endPos = [cx + (130 * intensity), cy, -zoom];
            } else if (move === "panLeft") {
                startPos = [cx + (130 * intensity), cy, -zoom];
                endPos = [cx - (130 * intensity), cy, -zoom];
            } else if (move === "craneUp") {
                startPos = [cx, cy + (110 * intensity), -zoom];
                endPos = [cx, cy - (110 * intensity), -zoom + (120 * intensity)];
            } else if (move === "orbit") {
                startPos = [cx - (220 * intensity), cy - (40 * intensity), -zoom + (60 * intensity)];
                endPos = [cx + (220 * intensity), cy + (40 * intensity), -zoom + (140 * intensity)];
            } else if (move === "subtleFloat") {
                endPos = [cx + (65 * intensity), cy - (35 * intensity), -zoom + (110 * intensity)];
            }

            if (camPos) {
                camPos.setValueAtTime(startTime, startPos);
                camPos.setValueAtTime(endTime, endPos);
                try {
                    var ease = new KeyframeEase(0, 66);
                    camPos.setTemporalEaseAtKey(1, [ease], [ease]);
                    camPos.setTemporalEaseAtKey(2, [ease], [ease]);
                } catch (eEase) {}
            }

            return {
                compId: comp.id,
                compName: comp.name,
                cameraName: cam.name,
                cameraPreset: presetKey,
                cameraZoom: Math.round(zoom * 100) / 100,
                cameraMove: move,
                enableDof: p.enableDof === true,
                planeCount: placements.length,
                zRange: [zNear, zFar],
                placements: placements
            };
        });
    }

    // Register on aeBridge.handlers
    var h = $.global.aeBridge.handlers;
    h.ae_set_3d_renderer = set3dRenderer;
    h.set3dRenderer = set3dRenderer;
    h.ae_make_3d = make3d;
    h.make3d = make3d;
    h.ae_set_extrusion = setExtrusion;
    h.setExtrusion = setExtrusion;
    h.ae_set_3d_geometry = set3dGeometry;
    h.set3dGeometry = set3dGeometry;
    h.ae_set_material = setMaterial;
    h.setMaterial = setMaterial;
    h.ae_import_3d_model = import3dModel;
    h.import3dModel = import3dModel;
    h.ae_create_3d_primitive = create3dPrimitive;
    h.create3dPrimitive = create3dPrimitive;
    h.ae_arrange_3d = arrange3d;
    h.arrange3d = arrange3d;
    h.ae_create_parallax_scene = createParallaxScene;
    h.createParallaxScene = createParallaxScene;
})();
