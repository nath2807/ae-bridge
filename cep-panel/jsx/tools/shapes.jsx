// Shapes & Masks tools for AE Bridge (Phase 2)
// Pure ES3 ExtendScript - no ES6 syntax, no eval.

(function () {
    if (!$.global.aeBridge) {
        throw new Error("aeBridge not initialized before loading shapes.jsx");
    }

    var ELLIPSE_KAPPA = 0.5522847498307936; // 4 * (sqrt(2) - 1) / 3

    var MASK_MODE_FROM_STRING = {
        "ADD": MaskMode.ADD,
        "SUBTRACT": MaskMode.SUBTRACT,
        "INTERSECT": MaskMode.INTERSECT,
        "LIGHTEN": MaskMode.LIGHTEN,
        "DARKEN": MaskMode.DARKEN,
        "DIFFERENCE": MaskMode.DIFFERENCE,
        "NONE": MaskMode.NONE
    };

    var LINE_CAP_MAP = {
        "butt": 1,
        "round": 2,
        "projecting": 3
    };

    var LINE_JOIN_MAP = {
        "miter": 1,
        "round": 2,
        "bevel": 3
    };

    var TRIM_MULTIPLE_MAP = {
        "simultaneously": 1,
        "individually": 2
    };

    var REPEATER_COMPOSITE_MAP = {
        "below": 1,
        "above": 2
    };

    var MERGE_MODE_MAP = {
        "merge": 1,
        "add": 2,
        "subtract": 3,
        "intersect": 4,
        "excludeintersections": 5
    };

    var WIGGLE_POINTS_MAP = {
        "corner": 1,
        "smooth": 2
    };

    function maskModeToString(mode) {
        if (mode === MaskMode.ADD) return "ADD";
        if (mode === MaskMode.SUBTRACT) return "SUBTRACT";
        if (mode === MaskMode.INTERSECT) return "INTERSECT";
        if (mode === MaskMode.LIGHTEN) return "LIGHTEN";
        if (mode === MaskMode.DARKEN) return "DARKEN";
        if (mode === MaskMode.DIFFERENCE) return "DIFFERENCE";
        if (mode === MaskMode.NONE) return "NONE";
        return String(mode);
    }

    function resolveMaskMode(value) {
        if (value === undefined || value === null || value === "") {
            return MaskMode.ADD;
        }
        var key = String(value).toUpperCase();
        if (MASK_MODE_FROM_STRING.hasOwnProperty(key)) {
            return MASK_MODE_FROM_STRING[key];
        }
        throw new Error("Unsupported maskMode: '" + value + "'. Expected ADD, SUBTRACT, INTERSECT, LIGHTEN, DARKEN, DIFFERENCE, or NONE.");
    }

    function makeZeroTangents(count) {
        var arr = [];
        for (var i = 0; i < count; i++) {
            arr.push([0, 0]);
        }
        return arr;
    }

    function clonePoints(pts) {
        var out = [];
        if (!pts) return out;
        for (var i = 0; i < pts.length; i++) {
            out.push([Number(pts[i][0]), Number(pts[i][1])]);
        }
        return out;
    }

    function normalizeTangents(tangents, vertexCount, label) {
        if (tangents === undefined || tangents === null || tangents.length === 0) {
            return makeZeroTangents(vertexCount);
        }
        if (tangents.length !== vertexCount) {
            throw new Error(label + " length (" + tangents.length + ") must match vertices length (" + vertexCount + ").");
        }
        return clonePoints(tangents);
    }

    function buildShapeFromGeometry(shapeType, params, defaultWidth, defaultHeight) {
        var shape = new Shape();
        var sType = String(shapeType || "rectangle").toLowerCase();

        if (sType === "rectangle" || sType === "ellipse") {
            var bx = 0;
            var by = 0;
            var bw = defaultWidth;
            var bh = defaultHeight;
            if (params && params.bounds) {
                bx = Number(params.bounds.x);
                by = Number(params.bounds.y);
                bw = Number(params.bounds.width);
                bh = Number(params.bounds.height);
            }
            if (!(bw > 0) || !(bh > 0)) {
                throw new Error("bounds width and height must be positive numbers.");
            }

            if (sType === "rectangle") {
                shape.vertices = [
                    [bx, by],
                    [bx + bw, by],
                    [bx + bw, by + bh],
                    [bx, by + bh]
                ];
                shape.inTangents = makeZeroTangents(4);
                shape.outTangents = makeZeroTangents(4);
                shape.closed = true;
            } else {
                var cx = bx + bw / 2.0;
                var cy = by + bh / 2.0;
                var rx = bw / 2.0;
                var ry = bh / 2.0;
                var kx = rx * ELLIPSE_KAPPA;
                var ky = ry * ELLIPSE_KAPPA;

                shape.vertices = [
                    [cx, cy - ry],
                    [cx + rx, cy],
                    [cx, cy + ry],
                    [cx - rx, cy]
                ];
                shape.inTangents = [
                    [-kx, 0],
                    [0, -ky],
                    [kx, 0],
                    [0, ky]
                ];
                shape.outTangents = [
                    [kx, 0],
                    [0, ky],
                    [-kx, 0],
                    [0, -ky]
                ];
                shape.closed = true;
            }
            return shape;
        }

        if (sType === "path") {
            if (!params || !params.vertices || params.vertices.length < 2) {
                throw new Error("vertices array with at least 2 [x, y] points is required when shapeType is 'path'.");
            }
            var verts = clonePoints(params.vertices);
            shape.vertices = verts;
            shape.inTangents = normalizeTangents(params.inTangents, verts.length, "inTangents");
            shape.outTangents = normalizeTangents(params.outTangents, verts.length, "outTangents");
            shape.closed = (params.closed !== undefined) ? !!params.closed : true;
            return shape;
        }

        throw new Error("Unsupported shapeType: '" + shapeType + "'. Expected 'rectangle', 'ellipse', or 'path'.");
    }

    function readPropValue(prop, evalTime) {
        if (!prop) return null;
        if (evalTime !== undefined && evalTime !== null) {
            return prop.valueAtTime(evalTime, false);
        }
        return prop.value;
    }

    function serializeMask(mask, indexOverride, evalTime) {
        var shapeVal = readPropValue(mask.property("ADBE Mask Shape"), evalTime);
        var featherVal = readPropValue(mask.property("ADBE Mask Feather"), evalTime);
        var opacityVal = readPropValue(mask.property("ADBE Mask Opacity"), evalTime);
        var expansionVal = readPropValue(mask.property("ADBE Mask Expansion"), evalTime);

        return {
            index: indexOverride !== undefined ? indexOverride : mask.propertyIndex,
            name: mask.name,
            maskMode: maskModeToString(mask.maskMode),
            inverted: !!mask.inverted,
            opacity: opacityVal !== null ? Number(opacityVal) : 100,
            feather: featherVal ? [Number(featherVal[0]), Number(featherVal[1])] : [0, 0],
            expansion: expansionVal !== null ? Number(expansionVal) : 0,
            vertices: shapeVal ? clonePoints(shapeVal.vertices) : [],
            inTangents: shapeVal ? clonePoints(shapeVal.inTangents) : [],
            outTangents: shapeVal ? clonePoints(shapeVal.outTangents) : [],
            closed: shapeVal ? !!shapeVal.closed : true
        };
    }

    function findMask(layer, maskRef) {
        var maskParade = layer.property("ADBE Mask Parade");
        if (!maskParade) {
            throw new Error("Layer '" + layer.name + "' does not support masks.");
        }
        if (maskRef === undefined || maskRef === null) {
            throw new Error("maskRef is required (1-based index, mask name, or { maskIndex, maskName }).");
        }

        var targetIndex = null;
        var targetName = null;

        if (typeof maskRef === "number") {
            targetIndex = Number(maskRef);
        } else if (typeof maskRef === "string") {
            targetName = maskRef;
        } else if (typeof maskRef === "object") {
            if (maskRef.maskIndex !== undefined && maskRef.maskIndex !== null && maskRef.maskIndex !== "") {
                targetIndex = Number(maskRef.maskIndex);
            } else if (maskRef.maskName !== undefined && maskRef.maskName !== null && maskRef.maskName !== "") {
                targetName = String(maskRef.maskName);
            }
        }

        if (targetIndex !== null) {
            if (targetIndex >= 1 && targetIndex <= maskParade.numProperties) {
                return maskParade.property(targetIndex);
            }
            throw new Error("Mask index " + targetIndex + " out of range (1-" + maskParade.numProperties + ") on layer '" + layer.name + "'.");
        }

        if (targetName !== null) {
            for (var i = 1; i <= maskParade.numProperties; i++) {
                var m = maskParade.property(i);
                if (m && m.name === targetName) {
                    return m;
                }
            }
            throw new Error("Mask named '" + targetName + "' not found on layer '" + layer.name + "'.");
        }

        throw new Error("Invalid maskRef: specify a 1-based maskIndex or maskName.");
    }

    function normalizeFeather(feather) {
        if (typeof feather === "number") {
            var f = Number(feather);
            return [f, f];
        }
        if (feather && feather.length >= 2) {
            return [Number(feather[0]), Number(feather[1])];
        }
        throw new Error("Invalid feather value: expected a non-negative number or [featherX, featherY].");
    }

    function setPropertySafe(group, matchName, fallbackName, value) {
        var prop = null;
        try {
            prop = group.property(matchName);
        } catch (e1) {
            prop = null;
        }
        if (!prop && fallbackName) {
            try {
                prop = group.property(fallbackName);
            } catch (e2) {
                prop = null;
            }
        }
        if (!prop) {
            throw new Error("Property '" + matchName + "' (fallback: '" + (fallbackName || "") + "') not found on '" + group.name + "'.");
        }
        prop.setValue(value);
        return prop;
    }

    function findVectorGroupRecursive(container, groupName, collectedNames) {
        if (!container || container.numProperties === undefined) return null;
        for (var i = 1; i <= container.numProperties; i++) {
            var prop = container.property(i);
            if (!prop) continue;
            if (prop.matchName === "ADBE Vector Group") {
                if (collectedNames) collectedNames.push(prop.name);
                if (prop.name === groupName) {
                    return prop;
                }
                var innerVectors = prop.property("ADBE Vectors Group");
                if (innerVectors) {
                    var nested = findVectorGroupRecursive(innerVectors, groupName, collectedNames);
                    if (nested) return nested;
                }
            }
        }
        return null;
    }

    // 1. ae_list_masks (read-only)
    function listMasks(params) {
        if (!params || !params.layerRef) {
            throw new Error("layerRef is required for ae_list_masks.");
        }
        var comp = findComp(params.compRef);
        var layer = findLayer(comp, params.layerRef);
        var evalTime = (params.time !== undefined && params.time !== null) ? Number(params.time) : null;
        var maskParade = layer.property("ADBE Mask Parade");
        var masks = [];

        if (maskParade) {
            for (var i = 1; i <= maskParade.numProperties; i++) {
                var mask = maskParade.property(i);
                if (mask) {
                    masks.push(serializeMask(mask, i, evalTime));
                }
            }
        }

        return {
            compId: comp.id,
            compName: comp.name,
            layerIndex: layer.index,
            layerName: layer.name,
            maskCount: masks.length,
            masks: masks
        };
    }

    // 2. ae_add_mask (mutating)
    function addMask(params) {
        app.beginUndoGroup("AE Bridge: ae_add_mask");
        try {
            if (!params || !params.layerRef) {
                throw new Error("layerRef is required for ae_add_mask.");
            }
            var comp = findComp(params.compRef);
            var layer = findLayer(comp, params.layerRef);
            var maskParade = layer.property("ADBE Mask Parade");
            if (!maskParade || !maskParade.canAddProperty("ADBE Mask Atom")) {
                throw new Error("Layer '" + layer.name + "' does not support masks.");
            }

            var defaultW = (typeof layer.width === "number" && layer.width > 0) ? layer.width : comp.width;
            var defaultH = (typeof layer.height === "number" && layer.height > 0) ? layer.height : comp.height;
            var shapeVal = buildShapeFromGeometry(params.shapeType || "rectangle", params, defaultW, defaultH);

            var mask = maskParade.addProperty("ADBE Mask Atom");
            if (params.name !== undefined && params.name !== null && params.name !== "") {
                mask.name = String(params.name);
            }

            mask.property("ADBE Mask Shape").setValue(shapeVal);
            mask.maskMode = resolveMaskMode(params.maskMode);

            if (params.inverted !== undefined) {
                mask.inverted = !!params.inverted;
            }
            if (params.feather !== undefined) {
                mask.property("ADBE Mask Feather").setValue(normalizeFeather(params.feather));
            }
            if (params.expansion !== undefined) {
                mask.property("ADBE Mask Expansion").setValue(Number(params.expansion));
            }
            if (params.opacity !== undefined) {
                mask.property("ADBE Mask Opacity").setValue(Number(params.opacity));
            }

            return {
                compId: comp.id,
                compName: comp.name,
                layerIndex: layer.index,
                layerName: layer.name,
                maskCount: maskParade.numProperties,
                mask: serializeMask(mask, mask.propertyIndex, null)
            };
        } finally {
            app.endUndoGroup();
        }
    }

    // 3. ae_update_mask (mutating)
    function updateMask(params) {
        app.beginUndoGroup("AE Bridge: ae_update_mask");
        try {
            if (!params || !params.layerRef) {
                throw new Error("layerRef is required for ae_update_mask.");
            }
            var comp = findComp(params.compRef);
            var layer = findLayer(comp, params.layerRef);
            var mask = findMask(layer, params.maskRef);

            if (
                params.vertices !== undefined ||
                params.inTangents !== undefined ||
                params.outTangents !== undefined ||
                params.closed !== undefined
            ) {
                var shapeProp = mask.property("ADBE Mask Shape");
                var currentShape = shapeProp.value;
                var newShape = new Shape();

                var verts = (params.vertices !== undefined)
                    ? clonePoints(params.vertices)
                    : clonePoints(currentShape.vertices);

                if (verts.length < 2) {
                    throw new Error("Mask shape must contain at least 2 vertices.");
                }
                newShape.vertices = verts;

                if (params.inTangents !== undefined) {
                    newShape.inTangents = normalizeTangents(params.inTangents, verts.length, "inTangents");
                } else if (currentShape.inTangents && currentShape.inTangents.length === verts.length) {
                    newShape.inTangents = clonePoints(currentShape.inTangents);
                } else {
                    newShape.inTangents = makeZeroTangents(verts.length);
                }

                if (params.outTangents !== undefined) {
                    newShape.outTangents = normalizeTangents(params.outTangents, verts.length, "outTangents");
                } else if (currentShape.outTangents && currentShape.outTangents.length === verts.length) {
                    newShape.outTangents = clonePoints(currentShape.outTangents);
                } else {
                    newShape.outTangents = makeZeroTangents(verts.length);
                }

                newShape.closed = (params.closed !== undefined) ? !!params.closed : !!currentShape.closed;
                shapeProp.setValue(newShape);
            }

            if (params.name !== undefined && params.name !== null && params.name !== "") {
                mask.name = String(params.name);
            }
            if (params.maskMode !== undefined) {
                mask.maskMode = resolveMaskMode(params.maskMode);
            }
            if (params.inverted !== undefined) {
                mask.inverted = !!params.inverted;
            }
            if (params.feather !== undefined) {
                mask.property("ADBE Mask Feather").setValue(normalizeFeather(params.feather));
            }
            if (params.expansion !== undefined) {
                mask.property("ADBE Mask Expansion").setValue(Number(params.expansion));
            }
            if (params.opacity !== undefined) {
                mask.property("ADBE Mask Opacity").setValue(Number(params.opacity));
            }

            return {
                compId: comp.id,
                compName: comp.name,
                layerIndex: layer.index,
                layerName: layer.name,
                updated: true,
                mask: serializeMask(mask, mask.propertyIndex, null)
            };
        } finally {
            app.endUndoGroup();
        }
    }

    // 4. ae_remove_mask (mutating, destructive)
    function removeMask(params) {
        if (!params || params.confirm !== true) {
            throw new Error("Destructive action blocked for 'ae_remove_mask': pass confirm=true to proceed.");
        }
        app.beginUndoGroup("AE Bridge: ae_remove_mask");
        try {
            if (!params.layerRef) {
                throw new Error("layerRef is required for ae_remove_mask.");
            }
            var comp = findComp(params.compRef);
            var layer = findLayer(comp, params.layerRef);
            var maskParade = layer.property("ADBE Mask Parade");
            var mask = findMask(layer, params.maskRef);

            var removedInfo = {
                index: mask.propertyIndex,
                name: mask.name
            };
            mask.remove();

            return {
                compId: comp.id,
                compName: comp.name,
                layerIndex: layer.index,
                layerName: layer.name,
                removed: true,
                mask: removedInfo,
                remainingMasks: maskParade ? maskParade.numProperties : 0
            };
        } finally {
            app.endUndoGroup();
        }
    }

    // 5. ae_add_shape_path (mutating)
    function addShapePath(params) {
        app.beginUndoGroup("AE Bridge: ae_add_shape_path");
        try {
            if (!params || !params.vertices || params.vertices.length < 2) {
                throw new Error("vertices array with at least 2 [x, y] points is required for ae_add_shape_path.");
            }
            var comp = findComp(params.compRef);
            var shapeLayer = null;
            var createdNewLayer = false;

            if (params.layerRef) {
                shapeLayer = findLayer(comp, params.layerRef);
                if (!(shapeLayer instanceof ShapeLayer)) {
                    throw new Error("Layer '" + shapeLayer.name + "' is not a Shape Layer.");
                }
            } else {
                shapeLayer = comp.layers.addShape();
                createdNewLayer = true;
                if (params.name !== undefined && params.name !== null && params.name !== "") {
                    shapeLayer.name = String(params.name);
                }
            }

            var rootGroup = shapeLayer.property("ADBE Root Vectors Group");
            var vectorGroup = rootGroup.addProperty("ADBE Vector Group");
            if (params.groupName !== undefined && params.groupName !== null && params.groupName !== "") {
                vectorGroup.name = String(params.groupName);
            }

            var vectors = vectorGroup.property("ADBE Vectors Group");
            var pathGroup = vectors.addProperty("ADBE Vector Shape - Group");
            var pathProp = pathGroup.property("ADBE Vector Shape");

            var verts = clonePoints(params.vertices);
            var shapeObj = new Shape();
            shapeObj.vertices = verts;
            shapeObj.inTangents = normalizeTangents(params.inTangents, verts.length, "inTangents");
            shapeObj.outTangents = normalizeTangents(params.outTangents, verts.length, "outTangents");
            shapeObj.closed = (params.closed !== undefined) ? !!params.closed : true;
            pathProp.setValue(shapeObj);

            var strokeResult = null;
            if (params.stroke) {
                var strokeProp = vectors.addProperty("ADBE Vector Graphic - Stroke");
                var strokeCol = (params.stroke.color !== undefined) ? toColor(params.stroke.color) : [1, 1, 1];
                strokeProp.property("ADBE Vector Stroke Color").setValue(strokeCol);

                var strokeWidth = (params.stroke.width !== undefined) ? Number(params.stroke.width) : 2;
                strokeProp.property("ADBE Vector Stroke Width").setValue(strokeWidth);

                var strokeOpacity = (params.stroke.opacity !== undefined) ? Number(params.stroke.opacity) : 100;
                strokeProp.property("ADBE Vector Stroke Opacity").setValue(strokeOpacity);

                var lineCapKey = null;
                if (params.stroke.lineCap !== undefined) {
                    lineCapKey = String(params.stroke.lineCap).toLowerCase();
                    if (!LINE_CAP_MAP.hasOwnProperty(lineCapKey)) {
                        throw new Error("Unsupported stroke lineCap: '" + params.stroke.lineCap + "'. Expected 'butt', 'round', or 'projecting'.");
                    }
                    strokeProp.property("ADBE Vector Stroke Line Cap").setValue(LINE_CAP_MAP[lineCapKey]);
                }

                var lineJoinKey = null;
                if (params.stroke.lineJoin !== undefined) {
                    lineJoinKey = String(params.stroke.lineJoin).toLowerCase();
                    if (!LINE_JOIN_MAP.hasOwnProperty(lineJoinKey)) {
                        throw new Error("Unsupported stroke lineJoin: '" + params.stroke.lineJoin + "'. Expected 'miter', 'round', or 'bevel'.");
                    }
                    strokeProp.property("ADBE Vector Stroke Line Join").setValue(LINE_JOIN_MAP[lineJoinKey]);
                }

                var appliedDashes = null;
                if (params.stroke.dashes && params.stroke.dashes.length > 0) {
                    var dashesGroup = strokeProp.property("ADBE Vector Stroke Dashes");
                    if (!dashesGroup) {
                        throw new Error("Stroke Dashes group ('ADBE Vector Stroke Dashes') not found.");
                    }
                    var dashMatchNames = [
                        "ADBE Vector Stroke Dash 1",
                        "ADBE Vector Stroke Gap 1",
                        "ADBE Vector Stroke Dash 2",
                        "ADBE Vector Stroke Gap 2",
                        "ADBE Vector Stroke Dash 3",
                        "ADBE Vector Stroke Gap 3"
                    ];
                    appliedDashes = [];
                    var maxDashes = Math.min(params.stroke.dashes.length, dashMatchNames.length);
                    for (var d = 0; d < maxDashes; d++) {
                        var dv = Number(params.stroke.dashes[d]);
                        var dp = dashesGroup.addProperty(dashMatchNames[d]);
                        if (dp) {
                            dp.setValue(dv);
                        }
                        appliedDashes.push(dv);
                    }
                    if (params.stroke.dashOffset !== undefined) {
                        var offsetProp = dashesGroup.addProperty("ADBE Vector Stroke Offset");
                        if (offsetProp) {
                            offsetProp.setValue(Number(params.stroke.dashOffset));
                        }
                    }
                }

                strokeResult = {
                    color: strokeCol,
                    width: strokeWidth,
                    opacity: strokeOpacity,
                    lineCap: lineCapKey,
                    lineJoin: lineJoinKey,
                    dashes: appliedDashes,
                    dashOffset: (params.stroke.dashOffset !== undefined) ? Number(params.stroke.dashOffset) : null
                };
            }

            var fillResult = null;
            if (params.fill) {
                var fillProp = vectors.addProperty("ADBE Vector Graphic - Fill");
                var fillCol = toColor(params.fill.color);
                fillProp.property("ADBE Vector Fill Color").setValue(fillCol);
                var fillOpacity = (params.fill.opacity !== undefined) ? Number(params.fill.opacity) : 100;
                fillProp.property("ADBE Vector Fill Opacity").setValue(fillOpacity);
                fillResult = {
                    color: fillCol,
                    opacity: fillOpacity
                };
            }

            return {
                compId: comp.id,
                compName: comp.name,
                createdNewLayer: createdNewLayer,
                layer: layerSummary(shapeLayer),
                groupName: vectorGroup.name,
                groupIndex: vectorGroup.propertyIndex,
                pathName: pathGroup.name,
                vertexCount: verts.length,
                closed: shapeObj.closed,
                fill: fillResult,
                stroke: strokeResult
            };
        } finally {
            app.endUndoGroup();
        }
    }

    // 6. ae_add_shape_operator (mutating)
    function addShapeOperator(params) {
        app.beginUndoGroup("AE Bridge: ae_add_shape_operator");
        try {
            if (!params || !params.layerRef) {
                throw new Error("layerRef is required for ae_add_shape_operator.");
            }
            if (!params.operator) {
                throw new Error("operator is required ('trim', 'repeater', 'merge', 'wiggle', 'offset', or 'roundCorners').");
            }

            var comp = findComp(params.compRef);
            var layer = findLayer(comp, params.layerRef);
            if (!(layer instanceof ShapeLayer)) {
                throw new Error("Layer '" + layer.name + "' is not a Shape Layer.");
            }

            var rootGroup = layer.property("ADBE Root Vectors Group");
            var targetContainer = rootGroup;
            var targetGroupName = null;

            if (params.groupName !== undefined && params.groupName !== null && params.groupName !== "") {
                var availableGroups = [];
                var foundGroup = findVectorGroupRecursive(rootGroup, String(params.groupName), availableGroups);
                if (!foundGroup) {
                    throw new Error(
                        "Vector group '" + params.groupName + "' not found on Shape Layer '" + layer.name +
                        "'. Available groups: " + (availableGroups.length ? availableGroups.join(", ") : "(none)")
                    );
                }
                targetContainer = foundGroup.property("ADBE Vectors Group");
                targetGroupName = foundGroup.name;
            }

            var opType = String(params.operator);
            var cfg = params.settings || {};
            var matchName = null;
            var op = null;
            var appliedSettings = {};

            if (opType === "trim") {
                matchName = "ADBE Vector Filter - Trim";
                op = targetContainer.addProperty(matchName);
                if (cfg.start !== undefined) {
                    setPropertySafe(op, "ADBE Vector Trim Start", "Start", Number(cfg.start));
                    appliedSettings.start = Number(cfg.start);
                }
                if (cfg.end !== undefined) {
                    setPropertySafe(op, "ADBE Vector Trim End", "End", Number(cfg.end));
                    appliedSettings.end = Number(cfg.end);
                }
                if (cfg.offset !== undefined) {
                    setPropertySafe(op, "ADBE Vector Trim Offset", "Offset", Number(cfg.offset));
                    appliedSettings.offset = Number(cfg.offset);
                }
                if (cfg.trimMultipleShapes !== undefined) {
                    var trimKey = String(cfg.trimMultipleShapes).toLowerCase();
                    if (!TRIM_MULTIPLE_MAP.hasOwnProperty(trimKey)) {
                        throw new Error("Unsupported trimMultipleShapes: '" + cfg.trimMultipleShapes + "'. Expected 'simultaneously' or 'individually'.");
                    }
                    setPropertySafe(op, "ADBE Vector Trim Type", "Trim Multiple Shapes", TRIM_MULTIPLE_MAP[trimKey]);
                    appliedSettings.trimMultipleShapes = trimKey;
                }
            } else if (opType === "repeater") {
                matchName = "ADBE Vector Filter - Repeater";
                op = targetContainer.addProperty(matchName);
                if (cfg.copies !== undefined) {
                    setPropertySafe(op, "ADBE Vector Repeater Copies", "Copies", Number(cfg.copies));
                    appliedSettings.copies = Number(cfg.copies);
                }
                if (cfg.offset !== undefined) {
                    setPropertySafe(op, "ADBE Vector Repeater Offset", "Offset", Number(cfg.offset));
                    appliedSettings.offset = Number(cfg.offset);
                }
                if (cfg.composite !== undefined) {
                    var compKey = String(cfg.composite).toLowerCase();
                    if (!REPEATER_COMPOSITE_MAP.hasOwnProperty(compKey)) {
                        throw new Error("Unsupported repeater composite: '" + cfg.composite + "'. Expected 'below' or 'above'.");
                    }
                    setPropertySafe(op, "ADBE Vector Repeater Order", "Composite", REPEATER_COMPOSITE_MAP[compKey]);
                    appliedSettings.composite = compKey;
                }

                var repTransform = op.property("ADBE Vector Repeater Transform");
                if (repTransform) {
                    if (cfg.position !== undefined) {
                        var posVal = [Number(cfg.position[0]), Number(cfg.position[1])];
                        setPropertySafe(repTransform, "ADBE Vector Repeater Position", "Position", posVal);
                        appliedSettings.position = posVal;
                    }
                    if (cfg.scale !== undefined) {
                        var scaleVal = (typeof cfg.scale === "number")
                            ? [Number(cfg.scale), Number(cfg.scale)]
                            : [Number(cfg.scale[0]), Number(cfg.scale[1])];
                        setPropertySafe(repTransform, "ADBE Vector Repeater Scale", "Scale", scaleVal);
                        appliedSettings.scale = scaleVal;
                    }
                    if (cfg.rotation !== undefined) {
                        setPropertySafe(repTransform, "ADBE Vector Repeater Rotation", "Rotation", Number(cfg.rotation));
                        appliedSettings.rotation = Number(cfg.rotation);
                    }
                    if (cfg.startOpacity !== undefined) {
                        setPropertySafe(repTransform, "ADBE Vector Repeater Opacity 1", "Start Opacity", Number(cfg.startOpacity));
                        appliedSettings.startOpacity = Number(cfg.startOpacity);
                    }
                    if (cfg.endOpacity !== undefined) {
                        setPropertySafe(repTransform, "ADBE Vector Repeater Opacity 2", "End Opacity", Number(cfg.endOpacity));
                        appliedSettings.endOpacity = Number(cfg.endOpacity);
                    }
                }
            } else if (opType === "merge") {
                matchName = "ADBE Vector Filter - Merge";
                op = targetContainer.addProperty(matchName);
                if (cfg.mode !== undefined) {
                    var mergeKey = String(cfg.mode).toLowerCase();
                    if (!MERGE_MODE_MAP.hasOwnProperty(mergeKey)) {
                        throw new Error("Unsupported merge mode: '" + cfg.mode + "'. Expected 'merge', 'add', 'subtract', 'intersect', or 'excludeIntersections'.");
                    }
                    setPropertySafe(op, "ADBE Vector Merge Type", "Mode", MERGE_MODE_MAP[mergeKey]);
                    appliedSettings.mode = String(cfg.mode);
                }
            } else if (opType === "wiggle") {
                matchName = "ADBE Vector Filter - Roughen";
                op = targetContainer.addProperty(matchName);
                if (cfg.size !== undefined) {
                    setPropertySafe(op, "ADBE Vector Roughen Size", "Size", Number(cfg.size));
                    appliedSettings.size = Number(cfg.size);
                }
                if (cfg.detail !== undefined) {
                    setPropertySafe(op, "ADBE Vector Roughen Detail", "Detail", Number(cfg.detail));
                    appliedSettings.detail = Number(cfg.detail);
                }
                if (cfg.points !== undefined) {
                    var ptsKey = String(cfg.points).toLowerCase();
                    if (!WIGGLE_POINTS_MAP.hasOwnProperty(ptsKey)) {
                        throw new Error("Unsupported wiggle points: '" + cfg.points + "'. Expected 'corner' or 'smooth'.");
                    }
                    setPropertySafe(op, "ADBE Vector Roughen Points", "Points", WIGGLE_POINTS_MAP[ptsKey]);
                    appliedSettings.points = ptsKey;
                }
                if (cfg.wigglesPerSecond !== undefined) {
                    setPropertySafe(op, "ADBE Vector Temporal Freq", "Wiggles/Second", Number(cfg.wigglesPerSecond));
                    appliedSettings.wigglesPerSecond = Number(cfg.wigglesPerSecond);
                }
                if (cfg.correlation !== undefined) {
                    setPropertySafe(op, "ADBE Vector Correlation", "Correlation", Number(cfg.correlation));
                    appliedSettings.correlation = Number(cfg.correlation);
                }
                if (cfg.randomSeed !== undefined) {
                    setPropertySafe(op, "ADBE Vector Random Seed", "Random Seed", Number(cfg.randomSeed));
                    appliedSettings.randomSeed = Number(cfg.randomSeed);
                }
            } else if (opType === "offset") {
                matchName = "ADBE Vector Filter - Offset";
                op = targetContainer.addProperty(matchName);
                if (cfg.amount !== undefined) {
                    setPropertySafe(op, "ADBE Vector Offset Amount", "Amount", Number(cfg.amount));
                    appliedSettings.amount = Number(cfg.amount);
                }
                if (cfg.lineJoin !== undefined) {
                    var ljKey = String(cfg.lineJoin).toLowerCase();
                    if (!LINE_JOIN_MAP.hasOwnProperty(ljKey)) {
                        throw new Error("Unsupported offset lineJoin: '" + cfg.lineJoin + "'. Expected 'miter', 'round', or 'bevel'.");
                    }
                    setPropertySafe(op, "ADBE Vector Offset Line Join", "Line Join", LINE_JOIN_MAP[ljKey]);
                    appliedSettings.lineJoin = ljKey;
                }
                if (cfg.miterLimit !== undefined) {
                    setPropertySafe(op, "ADBE Vector Offset Miter Limit", "Miter Limit", Number(cfg.miterLimit));
                    appliedSettings.miterLimit = Number(cfg.miterLimit);
                }
                if (cfg.copies !== undefined) {
                    var copiesProp = op.property("ADBE Vector Offset Copies") || op.property("Copies");
                    if (!copiesProp) {
                        throw new Error("unsupported in AE " + app.version + ": Offset Paths 'copies' requires AE 17.5+.");
                    }
                    copiesProp.setValue(Number(cfg.copies));
                    appliedSettings.copies = Number(cfg.copies);
                }
                if (cfg.copyOffset !== undefined) {
                    var copyOffsetProp = op.property("ADBE Vector Offset Copy Offset") || op.property("Copy Offset");
                    if (!copyOffsetProp) {
                        throw new Error("unsupported in AE " + app.version + ": Offset Paths 'copyOffset' requires AE 17.5+.");
                    }
                    copyOffsetProp.setValue(Number(cfg.copyOffset));
                    appliedSettings.copyOffset = Number(cfg.copyOffset);
                }
            } else if (opType === "roundCorners") {
                matchName = "ADBE Vector Filter - RC";
                op = targetContainer.addProperty(matchName);
                if (cfg.radius !== undefined) {
                    setPropertySafe(op, "ADBE Vector RoundCorner Radius", "Radius", Number(cfg.radius));
                    appliedSettings.radius = Number(cfg.radius);
                }
            } else if (opType === "zigZag") {
                matchName = "ADBE Vector Filter - Zigzag";
                op = targetContainer.addProperty(matchName);
                if (cfg.size !== undefined) {
                    setPropertySafe(op, "ADBE Vector Zigzag Size", "Size", Number(cfg.size));
                    appliedSettings.size = Number(cfg.size);
                }
                if (cfg.ridgesPerSegment !== undefined) {
                    setPropertySafe(op, "ADBE Vector Zigzag Detail", "Ridges per segment", Number(cfg.ridgesPerSegment));
                    appliedSettings.ridgesPerSegment = Number(cfg.ridgesPerSegment);
                }
                if (cfg.points !== undefined) {
                    var zzKey = String(cfg.points).toLowerCase();
                    if (!WIGGLE_POINTS_MAP.hasOwnProperty(zzKey)) {
                        throw new Error("Unsupported zigZag points: '" + cfg.points + "'. Expected 'corner' or 'smooth'.");
                    }
                    setPropertySafe(op, "ADBE Vector Zigzag Points", "Points", WIGGLE_POINTS_MAP[zzKey]);
                    appliedSettings.points = zzKey;
                }
            } else if (opType === "puckerBloat") {
                matchName = "ADBE Vector Filter - PB";
                op = targetContainer.addProperty(matchName);
                if (cfg.amount !== undefined) {
                    setPropertySafe(op, "ADBE Vector PuckerBloat Amount", "Amount", Number(cfg.amount));
                    appliedSettings.amount = Number(cfg.amount);
                }
            } else if (opType === "twist") {
                matchName = "ADBE Vector Filter - Twist";
                op = targetContainer.addProperty(matchName);
                if (cfg.angle !== undefined) {
                    setPropertySafe(op, "ADBE Vector Twist Angle", "Angle", Number(cfg.angle));
                    appliedSettings.angle = Number(cfg.angle);
                }
                if (cfg.center !== undefined) {
                    var centerVal = [Number(cfg.center[0]), Number(cfg.center[1])];
                    setPropertySafe(op, "ADBE Vector Twist Center", "Center", centerVal);
                    appliedSettings.center = centerVal;
                }
            } else if (opType === "wiggleTransform") {
                matchName = "ADBE Vector Filter - Wiggler";
                op = targetContainer.addProperty(matchName);
                if (cfg.wigglesPerSecond !== undefined) {
                    setPropertySafe(op, "ADBE Vector Xform Temporal Freq", "Wiggles/Second", Number(cfg.wigglesPerSecond));
                    appliedSettings.wigglesPerSecond = Number(cfg.wigglesPerSecond);
                }
                if (cfg.correlation !== undefined) {
                    setPropertySafe(op, "ADBE Vector Correlation", "Correlation", Number(cfg.correlation));
                    appliedSettings.correlation = Number(cfg.correlation);
                }
                if (cfg.randomSeed !== undefined) {
                    setPropertySafe(op, "ADBE Vector Random Seed", "Random Seed", Number(cfg.randomSeed));
                    appliedSettings.randomSeed = Number(cfg.randomSeed);
                }
                var wigTr = op.property("ADBE Vector Wiggler Transform");
                if (wigTr) {
                    if (cfg.position !== undefined) {
                        var wPos = [Number(cfg.position[0]), Number(cfg.position[1])];
                        setPropertySafe(wigTr, "ADBE Vector Wiggler Position", "Position", wPos);
                        appliedSettings.position = wPos;
                    }
                    if (cfg.scale !== undefined) {
                        var wScale = (typeof cfg.scale === "number")
                            ? [Number(cfg.scale), Number(cfg.scale)]
                            : [Number(cfg.scale[0]), Number(cfg.scale[1])];
                        setPropertySafe(wigTr, "ADBE Vector Wiggler Scale", "Scale", wScale);
                        appliedSettings.scale = wScale;
                    }
                    if (cfg.rotation !== undefined) {
                        setPropertySafe(wigTr, "ADBE Vector Wiggler Rotation", "Rotation", Number(cfg.rotation));
                        appliedSettings.rotation = Number(cfg.rotation);
                    }
                }
            } else {
                throw new Error("Unsupported shape operator: '" + opType + "'. Expected 'trim', 'repeater', 'merge', 'wiggle', 'offset', 'roundCorners', 'zigZag', 'puckerBloat', 'twist', or 'wiggleTransform'.");
            }

            if (params.name !== undefined && params.name !== null && params.name !== "") {
                op.name = String(params.name);
            }

            return {
                compId: comp.id,
                compName: comp.name,
                layerIndex: layer.index,
                layerName: layer.name,
                targetGroup: targetGroupName,
                operator: opType,
                matchName: matchName,
                operatorName: op.name,
                operatorIndex: op.propertyIndex,
                settings: appliedSettings
            };
        } finally {
            app.endUndoGroup();
        }
    }

    // 7. ae_add_shape_gradient (mutating)
    function addShapeGradient(params) {
        if (!params || !params.layerRef) {
            throw new Error("layerRef is required for ae_add_shape_gradient.");
        }
        return withUndo("AE Bridge: ae_add_shape_gradient", function () {
            var comp = findComp(params.compRef);
            var layer = findLayer(comp, params.layerRef);
            if (!(layer instanceof ShapeLayer)) {
                throw new Error("Layer '" + layer.name + "' is not a ShapeLayer.");
            }
            var rootContents = layer.property("ADBE Root Vectors Group");
            if (!rootContents) {
                throw new Error("Shape Layer '" + layer.name + "' has no ADBE Root Vectors Group.");
            }

            var targetContainer = rootContents;
            var targetGroupName = null;
            if (params.groupName !== undefined && params.groupName !== null && params.groupName !== "") {
                var want = String(params.groupName);
                var found = null;
                for (var g = 1; g <= rootContents.numProperties; g++) {
                    var grp = rootContents.property(g);
                    if (grp && grp.matchName === "ADBE Vector Group" && grp.name === want) {
                        found = grp;
                        break;
                    }
                }
                if (!found) {
                    throw new Error("Vector group '" + want + "' not found on Shape Layer '" + layer.name + "'.");
                }
                targetContainer = found.property("ADBE Vectors Group");
                targetGroupName = found.name;
            }

            var isStroke = (String(params.target || "fill").toLowerCase() === "stroke");
            var matchName = isStroke ? "ADBE Vector Graphic - G-Stroke" : "ADBE Vector Graphic - G-Fill";
            var gradProp = targetContainer.addProperty(matchName);
            if (!gradProp) {
                throw new Error("Failed to add shape gradient '" + matchName + "' to '" + layer.name + "'.");
            }
            if (params.name) gradProp.name = String(params.name);

            var applied = {};
            var gradType = String(params.gradientType || "linear").toLowerCase() === "radial" ? 2 : 1;
            setPropertySafe(gradProp, "ADBE Vector Grad Type", "Type", gradType);
            applied.gradientType = (gradType === 2) ? "radial" : "linear";

            if (params.startPoint && params.startPoint.length >= 2) {
                var sp = [Number(params.startPoint[0]), Number(params.startPoint[1])];
                setPropertySafe(gradProp, "ADBE Vector Grad Start Pt", "Start Point", sp);
                applied.startPoint = sp;
            }
            if (params.endPoint && params.endPoint.length >= 2) {
                var ep = [Number(params.endPoint[0]), Number(params.endPoint[1])];
                setPropertySafe(gradProp, "ADBE Vector Grad End Pt", "End Point", ep);
                applied.endPoint = ep;
            }
            if (params.highlightLength !== undefined) {
                setPropertySafe(gradProp, "ADBE Vector Grad HiLite Length", "Highlight Length", Number(params.highlightLength));
                applied.highlightLength = Number(params.highlightLength);
            }
            if (params.highlightAngle !== undefined) {
                setPropertySafe(gradProp, "ADBE Vector Grad HiLite Angle", "Highlight Angle", Number(params.highlightAngle));
                applied.highlightAngle = Number(params.highlightAngle);
            }
            if (params.opacity !== undefined) {
                setPropertySafe(
                    gradProp,
                    isStroke ? "ADBE Vector Stroke Opacity" : "ADBE Vector Fill Opacity",
                    "Opacity",
                    Number(params.opacity)
                );
                applied.opacity = Number(params.opacity);
            }
            if (isStroke && params.strokeWidth !== undefined) {
                setPropertySafe(gradProp, "ADBE Vector Stroke Width", "Stroke Width", Number(params.strokeWidth));
                applied.strokeWidth = Number(params.strokeWidth);
            }

            return {
                compId: comp.id,
                compName: comp.name,
                layerIndex: layer.index,
                layerName: layer.name,
                targetGroup: targetGroupName,
                target: isStroke ? "stroke" : "fill",
                matchName: matchName,
                gradientName: gradProp.name,
                applied: applied,
                colorsNote: "AE ExtendScript exposes gradient color stops (ADBE Vector Grad Colors) as CUSTOM_VALUE; edit stops in AE or apply an .ffx preset / Gradient Ramp effect for programmatic RGB stops."
            };
        });
    }

    // Register handlers on aeBridge.handlers (both ae_* and camelCase aliases)
    var h = $.global.aeBridge.handlers;
    h.ae_list_masks = listMasks;
    h.listMasks = listMasks;
    h.ae_add_mask = addMask;
    h.addMask = addMask;
    h.ae_update_mask = updateMask;
    h.updateMask = updateMask;
    h.ae_remove_mask = removeMask;
    h.removeMask = removeMask;
    h.ae_add_shape_path = addShapePath;
    h.addShapePath = addShapePath;
    h.ae_add_shape_operator = addShapeOperator;
    h.addShapeOperator = addShapeOperator;
    h.ae_add_shape_gradient = addShapeGradient;
    h.addShapeGradient = addShapeGradient;
})();
