// Animation tools for AE Bridge

(function () {
    if (!$.global.aeBridge) {
        throw new Error("aeBridge not initialized before loading animation.jsx");
    }

    function extractSimpleValue(prop) {
        return readPropertyValueSafe(prop).value;
    }

    function buildPropertyTree(item, depth) {
        if (!item) return null;
        var isProp = (item.propertyType === PropertyType.PROPERTY);
        var node = {
            name: item.name,
            matchName: item.matchName,
            type: isProp ? "property" : "group",
            numKeys: isProp ? item.numKeys : 0,
            canSetExpression: isProp ? !!item.canSetExpression : false
        };
        if (isProp) {
            var readInfo = readPropertyValueSafe(item);
            node.value = readInfo.value;
            node.unreadable = readInfo.unreadable;
            node.valueType = readInfo.valueType;
        }
        if (!isProp && depth > 0 && item.numProperties !== undefined) {
            node.children = [];
            for (var i = 1; i <= item.numProperties; i++) {
                var child = item.property(i);
                if (child) {
                    node.children.push(buildPropertyTree(child, depth - 1));
                }
            }
        }
        return node;
    }

    function listProperties(params) {
        var comp = findComp(params ? params.compRef : null);
        var layer = findLayer(comp, params ? params.layerRef : null);
        var depth = (params && params.depth !== undefined) ? Number(params.depth) : 2;

        var root = layer;
        if (params && params.path) {
            root = resolveProperty(layer, params.path);
        }

        return buildPropertyTree(root, depth);
    }

    function describePropertyTree(params) {
        var comp = findComp(params ? params.compRef : null);
        var layer = findLayer(comp, params ? params.layerRef : null);
        var maxDepth = (params && params.maxDepth !== undefined) ? Number(params.maxDepth) : 5;

        function traverse(propGroup, currentDepth, currentPath) {
            if (!propGroup || currentDepth > maxDepth) return null;
            var isProp = (propGroup.propertyType === PropertyType.PROPERTY);
            var node = {
                name: propGroup.name,
                matchName: propGroup.matchName,
                path: currentPath,
                propertyType: isProp ? "PROPERTY" : (propGroup.propertyType === PropertyType.INDEXED_GROUP ? "INDEXED_GROUP" : "NAMED_GROUP"),
                depth: currentDepth
            };

            if (isProp) {
                node.numKeys = propGroup.numKeys || 0;
                node.hasExpression = !!propGroup.hasExpression;
                node.expressionEnabled = !!propGroup.expressionEnabled;
                if (propGroup.hasExpression) {
                    node.expression = String(propGroup.expression || "");
                }
                node.isModified = !!propGroup.isModified;
                node.canVaryOverTime = !!propGroup.canVaryOverTime;
                var treeReadInfo = readPropertyValueSafe(propGroup);
                node.value = treeReadInfo.value;
                node.unreadable = treeReadInfo.unreadable;
                node.valueType = treeReadInfo.valueType;
                node.propertyValueType = treeReadInfo.valueType;
            } else if (propGroup.numProperties !== undefined) {
                node.children = [];
                for (var i = 1; i <= propGroup.numProperties; i++) {
                    var child = propGroup.property(i);
                    if (child) {
                        var childPath = currentPath.slice(0);
                        childPath.push(child.name);
                        var childNode = traverse(child, currentDepth + 1, childPath);
                        if (childNode) {
                            node.children.push(childNode);
                        }
                    }
                }
            }

            return node;
        }

        var root = layer;
        var startPath = [];
        if (params && params.path) {
            root = resolveProperty(layer, params.path);
            startPath = (params.path instanceof Array) ? params.path : [String(params.path)];
        }

        return {
            layerName: layer.name,
            layerIndex: layer.index,
            tree: traverse(root, 0, startPath)
        };
    }

    function isArrayVal(val) {
        return val !== null && val !== undefined && Object.prototype.toString.call(val) === "[object Array]";
    }

    function roundNumberArray(val) {
        if (!isArrayVal(val)) return val;
        var out = [];
        for (var i = 0; i < val.length; i++) {
            out.push(typeof val[i] === "number" ? Math.round(val[i] * 1000) / 1000 : val[i]);
        }
        return out;
    }

    function getSpatialDimension(prop) {
        if (!prop) return 0;
        if (typeof PropertyValueType !== "undefined" && prop.propertyValueType !== undefined) {
            if (prop.propertyValueType === PropertyValueType.TwoD_SPATIAL) return 2;
            if (prop.propertyValueType === PropertyValueType.ThreeD_SPATIAL) return 3;
        }
        if (prop.isSpatial === true) {
            try {
                var v = prop.value;
                if (isArrayVal(v) && v.length === 2) return 2;
            } catch (e) {}
            return 3;
        }
        return 0;
    }

    function normalizeSpatialTangent(tangent, expectedDim, label) {
        if (!isArrayVal(tangent) && !(typeof tangent === "object" && tangent !== null && typeof tangent.length === "number")) {
            throw new Error(label + " must be an array of 2 or 3 numbers.");
        }
        if (tangent.length < 2 || tangent.length > 3) {
            throw new Error(label + " must contain 2 or 3 numeric elements.");
        }
        var nums = [];
        for (var i = 0; i < tangent.length; i++) {
            var n = Number(tangent[i]);
            if (isNaN(n) || !isFinite(n)) {
                throw new Error(label + " contains a non-finite number at index " + i + ".");
            }
            nums.push(n);
        }
        if (expectedDim === 2) {
            if (nums.length !== 2) {
                throw new Error(label + " must have 2 elements [x, y] for a 2D spatial property.");
            }
            return [nums[0], nums[1]];
        }
        // 3D spatial property: pad 2-element [x, y] with z = 0 for ergonomics on 2D Layer Position
        if (nums.length === 2) {
            return [nums[0], nums[1], 0];
        }
        return [nums[0], nums[1], nums[2]];
    }

    function zeroTangent(dim) {
        return dim === 2 ? [0, 0] : [0, 0, 0];
    }

    function validateRovingTarget(prop, keyIndex, rovingValue) {
        var spatialDim = getSpatialDimension(prop);
        if (spatialDim <= 0) {
            throw new Error("Property '" + prop.name + "' is not a spatial property (TwoD_SPATIAL or ThreeD_SPATIAL); roving keyframes require a spatial property.");
        }
        if (keyIndex < 1 || keyIndex > prop.numKeys) {
            throw new Error("Keyframe index " + keyIndex + " is out of range (1-" + prop.numKeys + ") on '" + prop.name + "'.");
        }
        if (Boolean(rovingValue) && (keyIndex <= 1 || keyIndex >= prop.numKeys)) {
            throw new Error("Cannot enable roving on keyframe " + keyIndex + " of " + prop.numKeys + " on '" + prop.name + "': roving is only allowed on intermediate keyframes (strictly between the first and last keyframe, requiring at least 3 keyframes).");
        }
    }

    function readSpatialKeyframeState(prop, keyIndex) {
        var state = {};
        if (typeof prop.keyInSpatialTangent === "function") {
            try {
                state.inSpatialTangent = roundNumberArray(prop.keyInSpatialTangent(keyIndex));
            } catch (e1) {}
        }
        if (typeof prop.keyOutSpatialTangent === "function") {
            try {
                state.outSpatialTangent = roundNumberArray(prop.keyOutSpatialTangent(keyIndex));
            } catch (e2) {}
        }
        if (typeof prop.keyRoving === "function") {
            try {
                state.roving = !!prop.keyRoving(keyIndex);
            } catch (e3) {}
        }
        if (typeof prop.keySpatialAutoBezier === "function") {
            try {
                state.spatialAutoBezier = !!prop.keySpatialAutoBezier(keyIndex);
            } catch (e4) {}
        }
        if (typeof prop.keySpatialContinuous === "function") {
            try {
                state.spatialContinuous = !!prop.keySpatialContinuous(keyIndex);
            } catch (e5) {}
        }
        return state;
    }

    function applySpatialSettings(prop, keyIndex, opts) {
        var spatialDim = getSpatialDimension(prop);
        if (spatialDim <= 0) {
            throw new Error("Property '" + prop.name + "' is not a spatial property (TwoD_SPATIAL or ThreeD_SPATIAL). Spatial tangents and roving only apply to spatial properties.");
        }

        // Validate ALL inputs before performing any AE mutations (AE does not roll back undo groups on throw)
        var inT = null;
        var outT = null;
        var hasTangents = (opts.inTangent !== undefined || opts.outTangent !== undefined);
        if (hasTangents) {
            var inRaw = opts.inTangent;
            var outRaw = opts.outTangent;

            if (inRaw === undefined) {
                if (typeof prop.keyInSpatialTangent === "function") {
                    try { inRaw = prop.keyInSpatialTangent(keyIndex); } catch (eIn) { inRaw = zeroTangent(spatialDim); }
                } else {
                    inRaw = zeroTangent(spatialDim);
                }
            }
            if (outRaw === undefined) {
                if (typeof prop.keyOutSpatialTangent === "function") {
                    try { outRaw = prop.keyOutSpatialTangent(keyIndex); } catch (eOut) { outRaw = zeroTangent(spatialDim); }
                } else {
                    outRaw = zeroTangent(spatialDim);
                }
            }

            inT = normalizeSpatialTangent(inRaw, spatialDim, "inTangent");
            outT = normalizeSpatialTangent(outRaw, spatialDim, "outTangent");
        }

        if (opts.roving !== undefined) {
            validateRovingTarget(prop, keyIndex, opts.roving);
        }

        // Disable autoBezier / continuous before applying manual tangents so AE preserves broken handles
        if (opts.autoBezier === false && typeof prop.setSpatialAutoBezierAtKey === "function") {
            prop.setSpatialAutoBezierAtKey(keyIndex, false);
        }
        if (opts.continuous === false && typeof prop.setSpatialContinuousAtKey === "function") {
            prop.setSpatialContinuousAtKey(keyIndex, false);
        }

        if (hasTangents) {
            prop.setSpatialTangentsAtKey(keyIndex, inT, outT);
        }

        if (opts.continuous === true && typeof prop.setSpatialContinuousAtKey === "function") {
            prop.setSpatialContinuousAtKey(keyIndex, true);
        }
        if (opts.autoBezier === true && typeof prop.setSpatialAutoBezierAtKey === "function") {
            prop.setSpatialAutoBezierAtKey(keyIndex, true);
        }

        if (opts.roving !== undefined) {
            if (Boolean(opts.roving) || (keyIndex > 1 && keyIndex < prop.numKeys)) {
                prop.setRovingAtKey(keyIndex, Boolean(opts.roving));
            }
        }
    }

    function getProperty(params) {
        if (!params || !params.path) {
            throw new Error("Property path is required for getProperty.");
        }
        var comp = findComp(params.compRef);
        var layer = findLayer(comp, params.layerRef);
        var prop = resolveProperty(layer, params.path);

        var isProp = (prop.propertyType === PropertyType.PROPERTY);
        var readInfo = isProp
            ? readPropertyValueSafe(prop)
            : { value: null, unreadable: true, valueType: "NO_VALUE" };
        var isSpatial = isProp ? (getSpatialDimension(prop) > 0) : false;
        var keyframes = [];

        if (isProp && !readInfo.unreadable && prop.numKeys > 0) {
            for (var k = 1; k <= prop.numKeys; k++) {
                var kTime = prop.keyTime(k);
                var kVal = null;
                try {
                    kVal = prop.keyValue(k);
                    if (isArrayVal(kVal)) {
                        kVal = roundNumberArray(kVal);
                    }
                } catch (e) {
                    kVal = null;
                }
                var kfEntry = {
                    index: k,
                    time: Math.round(kTime * 1000) / 1000,
                    value: kVal,
                    inInterpolationType: prop.keyInInterpolationType(k),
                    outInterpolationType: prop.keyOutInterpolationType(k)
                };
                if (isSpatial) {
                    var spatialState = readSpatialKeyframeState(prop, k);
                    if (spatialState.inSpatialTangent !== undefined) kfEntry.inSpatialTangent = spatialState.inSpatialTangent;
                    if (spatialState.outSpatialTangent !== undefined) kfEntry.outSpatialTangent = spatialState.outSpatialTangent;
                    if (spatialState.roving !== undefined) kfEntry.roving = spatialState.roving;
                    if (spatialState.spatialAutoBezier !== undefined) kfEntry.spatialAutoBezier = spatialState.spatialAutoBezier;
                    if (spatialState.spatialContinuous !== undefined) kfEntry.spatialContinuous = spatialState.spatialContinuous;
                }
                keyframes.push(kfEntry);
            }
        }

        return {
            name: prop.name,
            matchName: prop.matchName,
            type: isProp ? "property" : "group",
            isSpatial: isSpatial,
            value: readInfo.value,
            unreadable: readInfo.unreadable,
            valueType: readInfo.valueType,
            numKeys: isProp ? prop.numKeys : 0,
            keyframes: keyframes,
            canSetExpression: isProp ? !!prop.canSetExpression : false,
            expression: (isProp && prop.canSetExpression) ? prop.expression : "",
            expressionEnabled: (isProp && prop.canSetExpression) ? !!prop.expressionEnabled : false,
            expressionError: (isProp && prop.canSetExpression) ? (prop.expressionError || null) : null
        };
    }

    function setProperty(params) {
        return withUndo("Set Property", function () {
            if (!params || !params.path) {
                throw new Error("Property path is required for setProperty.");
            }
            if (params.value === undefined) {
                throw new Error("Value is required for setProperty.");
            }
            var comp = findComp(params.compRef);
            var layer = findLayer(comp, params.layerRef);
            var prop = resolveProperty(layer, params.path);

            if (prop.propertyType !== PropertyType.PROPERTY) {
                throw new Error("Cannot set value on '" + prop.name + "': target is a group, not a property.");
            }

            var val = coerceAndValidatePropertyValue(prop, params.value, comp, layer);

            prop.setValue(val);
            var readInfo = readPropertyValueSafe(prop);
            return {
                name: prop.name,
                matchName: prop.matchName,
                value: readInfo.value,
                valueType: readInfo.valueType
            };
        });
    }

    function getEaseDimension(prop) {
        if (prop.isSpatial) {
            return 1;
        }
        var readInfo = readPropertyValueSafe(prop);
        if (!readInfo.unreadable && readInfo.value instanceof Array && readInfo.value.length > 1) {
            return readInfo.value.length;
        }
        return 1;
    }

    function mapInterpolationType(name) {
        var lower = String(name).toLowerCase();
        if (lower === "linear") return KeyframeInterpolationType.LINEAR;
        if (lower === "bezier") return KeyframeInterpolationType.BEZIER;
        if (lower === "hold") return KeyframeInterpolationType.HOLD;
        throw new Error("Invalid keyframe interpolation type '" + name + "'. Expected 'linear', 'bezier', or 'hold'.");
    }

    function easeModeToInterpolationType(easeMode) {
        if (easeMode === "hold") return KeyframeInterpolationType.HOLD;
        if (easeMode === "linear" || !easeMode) return KeyframeInterpolationType.LINEAR;
        return KeyframeInterpolationType.BEZIER;
    }

    function applyKeyframeEasing(prop, keyIndex, kf, dim) {
        var easeMode = kf.ease || "linear";
        var hasSplitTypes = (kf.inType !== undefined || kf.outType !== undefined);

        if (hasSplitTypes) {
            var inInterp = kf.inType !== undefined ? mapInterpolationType(kf.inType) : easeModeToInterpolationType(easeMode);
            var outInterp = kf.outType !== undefined ? mapInterpolationType(kf.outType) : easeModeToInterpolationType(easeMode);

            if (inInterp === KeyframeInterpolationType.BEZIER || outInterp === KeyframeInterpolationType.BEZIER) {
                var splitInSpeed = kf.easeInSpeed !== undefined ? Number(kf.easeInSpeed) : 0;
                var splitOutSpeed = kf.easeOutSpeed !== undefined ? Number(kf.easeOutSpeed) : 0;
                var splitInInf = kf.easeInInfluence !== undefined ? Number(kf.easeInInfluence) : (easeMode === "easeOut" ? 0.1 : 33.33);
                var splitOutInf = kf.easeOutInfluence !== undefined ? Number(kf.easeOutInfluence) : (easeMode === "easeIn" ? 0.1 : 33.33);

                splitInInf = Math.max(0.1, Math.min(100, splitInInf));
                splitOutInf = Math.max(0.1, Math.min(100, splitOutInf));

                var splitInEases = [];
                var splitOutEases = [];
                for (var sd = 0; sd < dim; sd++) {
                    splitInEases.push(new KeyframeEase(splitInSpeed, splitInInf));
                    splitOutEases.push(new KeyframeEase(splitOutSpeed, splitOutInf));
                }
                try {
                    prop.setTemporalEaseAtKey(keyIndex, splitInEases, splitOutEases);
                } catch (eSplit) {}
            }

            prop.setInterpolationTypeAtKey(keyIndex, inInterp, outInterp);
            return;
        }

        if (easeMode === "hold") {
            prop.setInterpolationTypeAtKey(keyIndex, KeyframeInterpolationType.HOLD, KeyframeInterpolationType.HOLD);
            return;
        }
        if (easeMode === "linear") {
            prop.setInterpolationTypeAtKey(keyIndex, KeyframeInterpolationType.LINEAR, KeyframeInterpolationType.LINEAR);
            return;
        }

        var inSpeed = kf.easeInSpeed !== undefined ? Number(kf.easeInSpeed) : 0;
        var outSpeed = kf.easeOutSpeed !== undefined ? Number(kf.easeOutSpeed) : 0;
        var inInf = kf.easeInInfluence !== undefined ? Number(kf.easeInInfluence) : (easeMode === "easeOut" ? 0.1 : 33.33);
        var outInf = kf.easeOutInfluence !== undefined ? Number(kf.easeOutInfluence) : (easeMode === "easeIn" ? 0.1 : 33.33);

        inInf = Math.max(0.1, Math.min(100, inInf));
        outInf = Math.max(0.1, Math.min(100, outInf));

        var inEases = [];
        var outEases = [];
        for (var d = 0; d < dim; d++) {
            inEases.push(new KeyframeEase(inSpeed, inInf));
            outEases.push(new KeyframeEase(outSpeed, outInf));
        }

        try {
            prop.setTemporalEaseAtKey(keyIndex, inEases, outEases);
        } catch (e) {
            prop.setInterpolationTypeAtKey(keyIndex, KeyframeInterpolationType.BEZIER, KeyframeInterpolationType.BEZIER);
        }
    }

    function addKeyframes(params) {
        return withUndo("AE Bridge: ae_add_keyframes", function () {
            if (!params || !params.path) {
                throw new Error("Property path is required for addKeyframes.");
            }
            if (!params.keyframes || !isArrayVal(params.keyframes) || params.keyframes.length === 0) {
                throw new Error("keyframes array is required for addKeyframes.");
            }
            var comp = findComp(params.compRef);
            var layer = findLayer(comp, params.layerRef);
            var prop = resolveProperty(layer, params.path);

            if (prop.propertyType !== PropertyType.PROPERTY) {
                throw new Error("Target property '" + prop.name + "' is a group, not an animatable property.");
            }

            var spatialDim = getSpatialDimension(prop);
            // Pre-validate all interpolation & spatial/roving parameters before mutating any keyframes
            var projectedTimes = [];
            for (var ek = 1; ek <= prop.numKeys; ek++) {
                projectedTimes.push(Number(prop.keyTime(ek)));
            }
            for (var p = 0; p < params.keyframes.length; p++) {
                var checkKf = params.keyframes[p];
                var checkTime = Number(checkKf.time);
                if (checkKf.inType !== undefined) mapInterpolationType(checkKf.inType);
                if (checkKf.outType !== undefined) mapInterpolationType(checkKf.outType);
                if (checkKf.inSpatialTangent !== undefined || checkKf.outSpatialTangent !== undefined || checkKf.roving !== undefined) {
                    if (spatialDim <= 0) {
                        throw new Error("Property '" + prop.name + "' is not a spatial property (TwoD_SPATIAL or ThreeD_SPATIAL); inSpatialTangent, outSpatialTangent, and roving are only supported on spatial properties.");
                    }
                    if (checkKf.inSpatialTangent !== undefined) {
                        normalizeSpatialTangent(checkKf.inSpatialTangent, spatialDim, "inSpatialTangent");
                    }
                    if (checkKf.outSpatialTangent !== undefined) {
                        normalizeSpatialTangent(checkKf.outSpatialTangent, spatialDim, "outSpatialTangent");
                    }
                }
                var dupTime = false;
                for (var pt = 0; pt < projectedTimes.length; pt++) {
                    if (Math.abs(projectedTimes[pt] - checkTime) <= 0.0001) {
                        dupTime = true;
                        break;
                    }
                }
                if (!dupTime) {
                    projectedTimes.push(checkTime);
                }
            }
            projectedTimes.sort(function (a, b) { return a - b; });
            for (var pr = 0; pr < params.keyframes.length; pr++) {
                var rKf = params.keyframes[pr];
                if (rKf.roving === true) {
                    var rTime = Number(rKf.time);
                    var projIdx = -1;
                    for (var ti = 0; ti < projectedTimes.length; ti++) {
                        if (Math.abs(projectedTimes[ti] - rTime) <= 0.0001) {
                            projIdx = ti + 1;
                            break;
                        }
                    }
                    if (projIdx <= 1 || projIdx >= projectedTimes.length) {
                        throw new Error("Cannot enable roving on keyframe at time " + rTime + "s (index " + projIdx + " of " + projectedTimes.length + ") on '" + prop.name + "': roving is only allowed on intermediate keyframes (strictly between the first and last keyframe, requiring at least 3 keyframes).");
                    }
                }
            }

            var dim = getEaseDimension(prop);
            var prepared = [];

            // Pass 1: Insert all keyframe values so final numKeys and indices are established
            // (required for roving validation and out-of-order keyframe batches).
            for (var i = 0; i < params.keyframes.length; i++) {
                var kf = params.keyframes[i];
                var t = Number(kf.time);
                var v = coerceAndValidatePropertyValue(prop, kf.value, comp, layer);

                prop.setValueAtTime(t, v);
                prepared.push({ kf: kf, time: t, value: v });
            }

            // Pass 2: Apply temporal interpolation, easing, spatial tangents, and roving.
            var results = [];
            for (var j = 0; j < prepared.length; j++) {
                var entry = prepared[j];
                var itemKf = entry.kf;
                var keyIdx = prop.nearestKeyIndex(entry.time);

                if (itemKf.inType !== undefined || itemKf.outType !== undefined ||
                    itemKf.ease || itemKf.easeInInfluence !== undefined || itemKf.easeOutInfluence !== undefined ||
                    itemKf.easeInSpeed !== undefined || itemKf.easeOutSpeed !== undefined) {
                    applyKeyframeEasing(prop, keyIdx, itemKf, dim);
                }

                if (itemKf.inSpatialTangent !== undefined || itemKf.outSpatialTangent !== undefined || itemKf.roving !== undefined) {
                    applySpatialSettings(prop, keyIdx, {
                        inTangent: itemKf.inSpatialTangent,
                        outTangent: itemKf.outSpatialTangent,
                        roving: itemKf.roving
                    });
                }

                var resItem = {
                    index: keyIdx,
                    time: entry.time,
                    value: entry.value
                };
                if (typeof prop.keyInInterpolationType === "function") {
                    try { resItem.inInterpolationType = prop.keyInInterpolationType(keyIdx); } catch (eInI) {}
                }
                if (typeof prop.keyOutInterpolationType === "function") {
                    try { resItem.outInterpolationType = prop.keyOutInterpolationType(keyIdx); } catch (eOutI) {}
                }
                if (spatialDim > 0) {
                    var spState = readSpatialKeyframeState(prop, keyIdx);
                    if (spState.inSpatialTangent !== undefined) resItem.inSpatialTangent = spState.inSpatialTangent;
                    if (spState.outSpatialTangent !== undefined) resItem.outSpatialTangent = spState.outSpatialTangent;
                    if (spState.roving !== undefined) resItem.roving = spState.roving;
                }
                results.push(resItem);
            }

            return {
                name: prop.name,
                numKeys: prop.numKeys,
                added: results
            };
        });
    }

    function setSpatialKeyframe(params) {
        return withUndo("AE Bridge: ae_set_spatial_keyframe", function () {
            if (!params || !params.path) {
                throw new Error("Property path is required for ae_set_spatial_keyframe.");
            }
            if (params.keyIndex === undefined && params.time === undefined) {
                throw new Error("Either keyIndex or time is required for ae_set_spatial_keyframe.");
            }
            if (params.inTangent === undefined && params.outTangent === undefined &&
                params.autoBezier === undefined && params.continuous === undefined &&
                params.roving === undefined) {
                throw new Error("At least one spatial setting (inTangent, outTangent, autoBezier, continuous, or roving) is required.");
            }

            var comp = findComp(params.compRef);
            var layer = findLayer(comp, params.layerRef);
            var prop = resolveProperty(layer, params.path);

            if (prop.propertyType !== PropertyType.PROPERTY) {
                throw new Error("Target property '" + prop.name + "' is a group, not an animatable property.");
            }
            if (getSpatialDimension(prop) <= 0) {
                throw new Error("Property '" + prop.name + "' is not a spatial property (TwoD_SPATIAL or ThreeD_SPATIAL).");
            }
            if (prop.numKeys <= 0) {
                throw new Error("Property '" + prop.name + "' has no keyframes.");
            }

            var keyIndex;
            if (params.keyIndex !== undefined && params.keyIndex !== null) {
                keyIndex = Number(params.keyIndex);
                if (isNaN(keyIndex) || keyIndex !== Math.floor(keyIndex) || keyIndex < 1 || keyIndex > prop.numKeys) {
                    throw new Error("Keyframe index " + params.keyIndex + " is out of range (1-" + prop.numKeys + ") on '" + prop.name + "'.");
                }
            } else {
                var targetTime = Number(params.time);
                var nearest = prop.nearestKeyIndex(targetTime);
                if (Math.abs(prop.keyTime(nearest) - targetTime) > 0.001) {
                    throw new Error("No keyframe found within 0.001s of time " + targetTime + " on '" + prop.name + "' (nearest keyframe " + nearest + " is at " + prop.keyTime(nearest) + "s).");
                }
                keyIndex = nearest;
            }

            applySpatialSettings(prop, keyIndex, {
                inTangent: params.inTangent,
                outTangent: params.outTangent,
                autoBezier: params.autoBezier,
                continuous: params.continuous,
                roving: params.roving
            });

            var state = readSpatialKeyframeState(prop, keyIndex);
            var out = {
                compId: comp.id,
                compName: comp.name,
                layerIndex: layer.index,
                layerName: layer.name,
                property: prop.name,
                matchName: prop.matchName,
                keyIndex: keyIndex,
                time: Math.round(prop.keyTime(keyIndex) * 1000) / 1000
            };
            if (state.inSpatialTangent !== undefined) out.inSpatialTangent = state.inSpatialTangent;
            if (state.outSpatialTangent !== undefined) out.outSpatialTangent = state.outSpatialTangent;
            if (state.spatialAutoBezier !== undefined) out.spatialAutoBezier = state.spatialAutoBezier;
            if (state.spatialContinuous !== undefined) out.spatialContinuous = state.spatialContinuous;
            if (state.roving !== undefined) out.roving = state.roving;
            return out;
        });
    }

    function removeKeyframes(params) {
        return withUndo("Remove Keyframes", function () {
            if (!params || !params.path) {
                throw new Error("Property path is required for removeKeyframes.");
            }
            var comp = findComp(params.compRef);
            var layer = findLayer(comp, params.layerRef);
            var prop = resolveProperty(layer, params.path);

            if (prop.propertyType !== PropertyType.PROPERTY) {
                throw new Error("Target property '" + prop.name + "' is a group, not an animatable property.");
            }

            var times = params.times;
            var removedCount = 0;

            if (times && times instanceof Array && times.length > 0) {
                for (var i = 0; i < times.length; i++) {
                    var targetTime = Number(times[i]);
                    if (prop.numKeys > 0) {
                        var kIdx = prop.nearestKeyIndex(targetTime);
                        if (Math.abs(prop.keyTime(kIdx) - targetTime) <= 0.001) {
                            prop.removeKey(kIdx);
                            removedCount++;
                        }
                    }
                }
            } else {
                removedCount = prop.numKeys;
                while (prop.numKeys > 0) {
                    prop.removeKey(1);
                }
            }

            return {
                name: prop.name,
                removedCount: removedCount,
                remainingKeys: prop.numKeys
            };
        });
    }

    function setExpression(params) {
        return withUndo("AE Bridge: ae_set_expression", function () {
            if (!params || !params.path) {
                throw new Error("Property path is required for setExpression.");
            }
            if (params.expression === undefined && params.enabled === undefined) {
                throw new Error("At least one of 'expression' or 'enabled' is required for ae_set_expression.");
            }
            var comp = findComp(params.compRef);
            var layer = findLayer(comp, params.layerRef);
            var prop = resolveProperty(layer, params.path);

            if (prop.propertyType !== PropertyType.PROPERTY || !prop.canSetExpression) {
                throw new Error("Target property '" + prop.name + "' does not support expressions.");
            }

            if (params.expression !== undefined && params.expression !== null) {
                var expr = String(params.expression);
                if (expr === "") {
                    prop.expression = "";
                    prop.expressionEnabled = false;
                } else {
                    prop.expression = expr;
                    prop.expressionEnabled = (params.enabled !== undefined) ? !!params.enabled : true;
                }
            } else if (params.enabled !== undefined) {
                // Toggle expressionEnabled without wiping prop.expression
                prop.expressionEnabled = !!params.enabled;
            }

            var exprErr = prop.expressionError || null;
            var exprChecks = [];
            if (params.expression !== undefined && params.expression !== null) {
                exprChecks.push({
                    field: "expression",
                    expected: String(params.expression),
                    actual: String(prop.expression || ""),
                    reason: "Property expression did not match requested string."
                });
            }
            var expectedEnabled = (params.expression !== undefined && params.expression !== null)
                ? (String(params.expression) === "" ? false : (params.enabled !== undefined ? !!params.enabled : true))
                : !!params.enabled;
            exprChecks.push({
                field: "expressionEnabled",
                expected: expectedEnabled,
                actual: !!prop.expressionEnabled,
                reason: "Expression enabled state differed from requested state (AE disables expressions that fail compilation)."
            });
            if (exprErr) {
                exprChecks.push({
                    field: "expressionError",
                    expected: null,
                    actual: exprErr,
                    passed: false,
                    reason: "Expression failed evaluation in After Effects: " + exprErr
                });
            }

            return {
                compId: comp.id,
                compName: comp.name,
                layerIndex: layer.index,
                layerName: layer.name,
                name: prop.name,
                matchName: prop.matchName,
                expression: prop.expression,
                expressionEnabled: !!prop.expressionEnabled,
                expressionError: exprErr,
                verified: buildVerificationBlock(exprChecks)
            };
        });
    }

    function collectExpressionErrorsInComp(comp, outList) {
        if (!comp || !comp.numLayers) return;

        function walkGroup(group, layer, pathPrefix) {
            if (!group || group.numProperties === undefined) return;
            for (var p = 1; p <= group.numProperties; p++) {
                var child = null;
                try { child = group.property(p); } catch (eGet) { continue; }
                if (!child) continue;

                var childPath = pathPrefix.slice(0);
                childPath.push(child.name);

                if (child.propertyType === PropertyType.PROPERTY) {
                    try {
                        if (child.canSetExpression && child.expressionError && String(child.expressionError).length > 0) {
                            outList.push({
                                compId: comp.id,
                                compName: comp.name,
                                layerIndex: layer.index,
                                layerName: layer.name,
                                propertyName: child.name,
                                matchName: child.matchName,
                                path: childPath,
                                expressionEnabled: !!child.expressionEnabled,
                                expression: String(child.expression || ""),
                                expressionError: String(child.expressionError)
                            });
                        }
                    } catch (eProp) {}
                } else if (child.numProperties !== undefined && child.numProperties > 0) {
                    walkGroup(child, layer, childPath);
                }
            }
        }

        for (var i = 1; i <= comp.numLayers; i++) {
            var layer = comp.layer(i);
            if (layer) {
                walkGroup(layer, layer, []);
            }
        }
    }

    function collectProjectExpressionErrors(compRef) {
        var errors = [];
        var scannedComps = 0;

        if (compRef) {
            var targetComp = findComp(compRef);
            scannedComps = 1;
            collectExpressionErrorsInComp(targetComp, errors);
        } else if (app.project) {
            for (var i = 1; i <= app.project.numItems; i++) {
                var item = app.project.items[i];
                if (item instanceof CompItem) {
                    scannedComps++;
                    collectExpressionErrorsInComp(item, errors);
                }
            }
        }

        return {
            scannedComps: scannedComps,
            errors: errors
        };
    }

    function autofixExpressions(params) {
        if (!app.project) {
            throw new Error("No active After Effects project found.");
        }
        if (typeof app.project.autoFixExpressions !== "function") {
            throw new Error("app.project.autoFixExpressions is not available in this After Effects runtime.");
        }
        if (!params || typeof params.oldText !== "string" || params.oldText.length === 0) {
            throw new Error("Non-empty oldText string is required for ae_autofix_expressions.");
        }
        if (typeof params.newText !== "string") {
            throw new Error("newText string is required for ae_autofix_expressions.");
        }

        var oldText = params.oldText;
        var newText = params.newText;
        var shouldScan = (params.scanErrors !== false);
        var beforeScan = shouldScan ? collectProjectExpressionErrors(params.compRef) : null;

        return withUndo("AE Bridge: ae_autofix_expressions", function () {
            app.project.autoFixExpressions(oldText, newText);

            var result = {
                oldText: oldText,
                newText: newText,
                scanned: shouldScan
            };

            if (shouldScan) {
                var afterScan = collectProjectExpressionErrors(params.compRef);
                var beforeCount = beforeScan ? beforeScan.errors.length : 0;
                result.scannedComps = afterScan.scannedComps;
                result.errorsBefore = beforeCount;
                result.fixedCount = Math.max(0, beforeCount - afterScan.errors.length);
                result.remainingErrorCount = afterScan.errors.length;
                result.remainingErrors = afterScan.errors;
            }

            return result;
        });
    }

    // Helper to add snappy keyframes on a property with strong ease-out curves
    function setSnappyKeyframes(prop, t0, v0, t1, v1, easeOutInf, easeInInf) {
        var dim = getEaseDimension(prop);
        prop.setValueAtTime(t0, v0);
        prop.setValueAtTime(t1, v1);

        var k1 = prop.nearestKeyIndex(t0);
        var k2 = prop.nearestKeyIndex(t1);

        var outInf = easeOutInf !== undefined ? easeOutInf : 80;
        var inInf = easeInInf !== undefined ? easeInInf : 80;

        applyKeyframeEasing(prop, k1, { ease: "bezier", easeOutInfluence: outInf, easeInInfluence: 33.33 }, dim);
        applyKeyframeEasing(prop, k2, { ease: "bezier", easeOutInfluence: 33.33, easeInInfluence: inInf }, dim);
    }

    function animateLayer(params) {
        return withUndo("Apply Animation Preset", function () {
            if (!params || !params.preset) {
                throw new Error("Animation preset name is required (e.g. 'fadeIn', 'scalePop', etc.).");
            }
            var comp = findComp(params.compRef);
            var layer = findLayer(comp, params.layerRef);
            var preset = String(params.preset).toLowerCase();
            var t0 = params.startTime !== undefined ? Number(params.startTime) : 0;
            var dur = params.duration !== undefined ? Number(params.duration) : 0.6;
            var t1 = t0 + dur;
            var opts = params.options || {};

            var transform = layer.property("ADBE Transform Group");

            if (preset === "fadein") {
                var op = transform.property("ADBE Opacity");
                setSnappyKeyframes(op, t0, 0, t1, 100, 80, 80);
                return { preset: "fadeIn", startTime: t0, duration: dur, layer: layer.name };
            }

            if (preset === "fadeout") {
                var opOut = transform.property("ADBE Opacity");
                setSnappyKeyframes(opOut, t0, 100, t1, 0, 80, 80);
                return { preset: "fadeOut", startTime: t0, duration: dur, layer: layer.name };
            }

            if (preset === "slideinleft" || preset === "slideinright" || preset === "slideinup" || preset === "slideindown") {
                var posProp = transform.property("ADBE Position");
                var endPos = posProp.value;
                var startPos = [endPos[0], endPos[1]];
                if (endPos.length >= 3) startPos.push(endPos[2]);

                var offsetDistX = opts.distance !== undefined ? Number(opts.distance) : comp.width;
                var offsetDistY = opts.distance !== undefined ? Number(opts.distance) : comp.height;

                if (preset === "slideinleft") startPos[0] = endPos[0] - offsetDistX;
                else if (preset === "slideinright") startPos[0] = endPos[0] + offsetDistX;
                else if (preset === "slideinup") startPos[1] = endPos[1] + offsetDistY;
                else if (preset === "slideindown") startPos[1] = endPos[1] - offsetDistY;

                setSnappyKeyframes(posProp, t0, startPos, t1, endPos, 85, 80);
                return { preset: params.preset, startTime: t0, duration: dur, layer: layer.name };
            }

            if (preset === "scalepop") {
                var scaleProp = transform.property("ADBE Scale");
                var baseScale = scaleProp.value;
                var dim = getEaseDimension(scaleProp);

                var zeroScale = dim === 3 ? [0, 0, 0] : [0, 0];
                var overScale = [];
                for (var s = 0; s < baseScale.length; s++) {
                    overScale.push(baseScale[s] * 1.10);
                }

                var tMid = t0 + dur * 0.7;
                scaleProp.setValueAtTime(t0, zeroScale);
                scaleProp.setValueAtTime(tMid, overScale);
                scaleProp.setValueAtTime(t1, baseScale);

                var k1 = scaleProp.nearestKeyIndex(t0);
                var k2 = scaleProp.nearestKeyIndex(tMid);
                var k3 = scaleProp.nearestKeyIndex(t1);

                applyKeyframeEasing(scaleProp, k1, { ease: "bezier", easeOutInfluence: 80, easeInInfluence: 40 }, dim);
                applyKeyframeEasing(scaleProp, k2, { ease: "bezier", easeOutInfluence: 70, easeInInfluence: 70 }, dim);
                applyKeyframeEasing(scaleProp, k3, { ease: "bezier", easeOutInfluence: 40, easeInInfluence: 80 }, dim);

                return { preset: "scalePop", startTime: t0, duration: dur, layer: layer.name };
            }

            if (preset === "spinin") {
                var rotProp = transform.property("ADBE Rotate Z") || transform.property("Rotation");
                var turns = opts.rotations !== undefined ? Number(opts.rotations) : 1;
                var startRot = -(turns * 360);
                setSnappyKeyframes(rotProp, t0, startRot, t1, 0, 85, 80);

                var opSpin = transform.property("ADBE Opacity");
                setSnappyKeyframes(opSpin, t0, 0, t1, 100, 80, 80);

                return { preset: "spinIn", startTime: t0, duration: dur, layer: layer.name };
            }

            if (preset === "blurin") {
                var fxParade = layer.property("ADBE Effect Parade");
                var blurFx = null;
                if (fxParade) {
                    for (var f = 1; f <= fxParade.numProperties; f++) {
                        var fx = fxParade.property(f);
                        if (fx && (fx.matchName === "ADBE Gaussian Blur 2" || fx.name === "Gaussian Blur")) {
                            blurFx = fx;
                            break;
                        }
                    }
                    if (!blurFx) {
                        try {
                            blurFx = fxParade.addProperty("ADBE Gaussian Blur 2");
                        } catch (e) {
                            blurFx = fxParade.addProperty("Gaussian Blur");
                        }
                    }
                }
                if (!blurFx) {
                    throw new Error("Could not add or find Gaussian Blur effect on layer.");
                }

                var blurProp = blurFx.property("ADBE Gaussian Blur 2-0001") || blurFx.property("Blurriness");
                var startBlur = opts.blurriness !== undefined ? Number(opts.blurriness) : 50;
                setSnappyKeyframes(blurProp, t0, startBlur, t1, 0, 80, 80);

                var opBlur = transform.property("ADBE Opacity");
                setSnappyKeyframes(opBlur, t0, 0, t1, 100, 80, 80);

                return { preset: "blurIn", startTime: t0, duration: dur, layer: layer.name };
            }

            if (preset === "typewriter") {
                if (!(layer instanceof TextLayer)) {
                    throw new Error("Preset 'typewriter' is only supported on text layers.");
                }
                var textProps = layer.property("ADBE Text Properties");
                var animators = textProps.property("ADBE Text Animators");
                var animator = animators.addProperty("ADBE Text Animator");
                animator.name = "Typewriter Effect";

                var animProps = animator.property("ADBE Text Animator Properties");
                var animOpacity = animProps.addProperty("ADBE Text Opacity");
                animOpacity.setValue(0);

                var selectors = animator.property("ADBE Text Selectors");
                var rangeSel = (selectors.numProperties > 0) ? selectors.property(1) : selectors.addProperty("ADBE Text Selector");

                var startProp = rangeSel.property("ADBE Text Percent Start");
                startProp.setValueAtTime(t0, 0);
                startProp.setValueAtTime(t1, 100);

                var kStart1 = startProp.nearestKeyIndex(t0);
                var kStart2 = startProp.nearestKeyIndex(t1);
                applyKeyframeEasing(startProp, kStart1, { ease: "linear" }, 1);
                applyKeyframeEasing(startProp, kStart2, { ease: "linear" }, 1);

                return { preset: "typewriter", startTime: t0, duration: dur, layer: layer.name };
            }

            throw new Error("Unknown animation preset: '" + params.preset + "'. Available presets: 'fadeIn', 'fadeOut', 'slideInLeft', 'slideInRight', 'slideInUp', 'slideInDown', 'scalePop', 'spinIn', 'blurIn', 'typewriter'.");
        });
    }

    // Register handlers on aeBridge.handlers
    var h = $.global.aeBridge.handlers;
    h.ae_list_properties = listProperties;
    h.listProperties = listProperties;
    h.ae_get_property = getProperty;
    h.getProperty = getProperty;
    h.ae_set_property = setProperty;
    h.setProperty = setProperty;
    h.ae_add_keyframes = addKeyframes;
    h.addKeyframes = addKeyframes;
    h.ae_set_spatial_keyframe = setSpatialKeyframe;
    h.setSpatialKeyframe = setSpatialKeyframe;
    h.ae_remove_keyframes = removeKeyframes;
    h.removeKeyframes = removeKeyframes;
    h.ae_set_expression = setExpression;
    h.setExpression = setExpression;
    h.ae_autofix_expressions = autofixExpressions;
    h.autofixExpressions = autofixExpressions;
    h.ae_animate = animateLayer;
    h.animateLayer = animateLayer;
    h.ae_describe_property_tree = describePropertyTree;
    h.describePropertyTree = describePropertyTree;
})();
