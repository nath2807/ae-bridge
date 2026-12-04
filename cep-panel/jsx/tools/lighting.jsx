// 3D Scene lighting, rigs, and environment lights tools for AE Bridge

(function () {
    if (!$.global.aeBridge) {
        throw new Error("aeBridge not initialized before loading lighting.jsx");
    }

    function addLightToComp(comp, name, type, pos, color, intensity, castsShadows) {
        var light = comp.layers.addLight(name, [comp.width / 2, comp.height / 2]);
        light.lightType = type;

        var tr = light.property("ADBE Transform Group");
        if (pos) {
            try { tr.property("ADBE Position").setValue(pos); } catch (e) {}
        }

        var opts = light.property("ADBE Light Options Group");
        if (opts) {
            if (color) { try { opts.property("ADBE Light Color").setValue(toColor(color)); } catch (e) {} }
            if (intensity !== undefined) { try { opts.property("ADBE Light Intensity").setValue(Number(intensity)); } catch (e) {} }
            if (castsShadows !== undefined) {
                var csProp = opts.property("ADBE Casts Shadows");
                if (csProp) { try { csProp.setValue(castsShadows ? 1 : 0); } catch (e) {} }
            }
        }
        return light;
    }

    function setupLighting(params) {
        return withUndo("Setup 3D Lighting", function () {
            var comp = findComp(params ? params.compRef : null);
            var preset = (params && params.preset) ? String(params.preset).toLowerCase() : "threepoint";
            var shadows = (params && params.shadows !== undefined) ? !!params.shadows : true;

            var cX = comp.width / 2;
            var cY = comp.height / 2;
            var created = [];

            // 1. Three Point
            if (preset === "threepoint") {
                var key = addLightToComp(comp, "Key Light", LightType.SPOT, [cX + 650, cY - 550, -1100], [1.0, 0.97, 0.94], 115, shadows);
                var kOpts = key.property("ADBE Light Options Group");
                if (kOpts) {
                    try { kOpts.property("ADBE Light Cone Angle").setValue(65); } catch (e) {}
                    try { kOpts.property("ADBE Light Cone Feather 2").setValue(50); } catch (e) {}
                    if (shadows) { try { kOpts.property("ADBE Light Shadow Diffusion").setValue(10); } catch (e) {} }
                }
                created.push(key.name);

                var fill = addLightToComp(comp, "Fill Light", LightType.POINT, [cX - 700, cY - 200, -850], [0.85, 0.92, 1.0], 55, false);
                created.push(fill.name);

                var rim = addLightToComp(comp, "Rim / Back Light", LightType.SPOT, [cX - 300, cY - 600, 900], [1.0, 1.0, 1.0], 95, false);
                created.push(rim.name);
            }

            // 2. Dramatic
            else if (preset === "dramatic") {
                var hardKey = addLightToComp(comp, "Dramatic Key Light", LightType.SPOT, [cX + 750, cY - 750, -600], [1.0, 0.96, 0.9], 135, shadows);
                var hkOpts = hardKey.property("ADBE Light Options Group");
                if (hkOpts) {
                    try { hkOpts.property("ADBE Light Cone Angle").setValue(45); } catch (e) {}
                    try { hkOpts.property("ADBE Light Cone Feather 2").setValue(25); } catch (e) {}
                    if (shadows) { try { hkOpts.property("ADBE Light Shadow Darkness").setValue(100); } catch (e) {} }
                }
                created.push(hardKey.name);

                var lowRim = addLightToComp(comp, "Subtle Edge Rim", LightType.POINT, [cX - 600, cY + 350, 700], [0.55, 0.75, 1.0], 40, false);
                created.push(lowRim.name);
            }

            // 3. Neon
            else if (preset === "neon") {
                var cyanLight = addLightToComp(comp, "Neon Cyan Light", LightType.POINT, [cX - 650, cY - 150, -450], [0.0, 0.94, 1.0], 125, shadows);
                created.push(cyanLight.name);

                var magentaLight = addLightToComp(comp, "Neon Magenta Light", LightType.POINT, [cX + 650, cY + 150, -350], [1.0, 0.08, 0.55], 125, shadows);
                created.push(magentaLight.name);

                var topPurple = addLightToComp(comp, "Neon Top Accent", LightType.POINT, [cX, cY - 600, 500], [0.65, 0.25, 1.0], 85, false);
                created.push(topPurple.name);
            }

            // 4. Studio
            else if (preset === "studio") {
                var sKey = addLightToComp(comp, "Studio Key", LightType.SPOT, [cX + 500, cY - 450, -1200], [1.0, 1.0, 1.0], 100, shadows);
                var sOpts = sKey.property("ADBE Light Options Group");
                if (sOpts) {
                    try { sOpts.property("ADBE Light Cone Angle").setValue(75); } catch (e) {}
                    try { sOpts.property("ADBE Light Cone Feather 2").setValue(75); } catch (e) {}
                    if (shadows) { try { sOpts.property("ADBE Light Shadow Diffusion").setValue(20); } catch (e) {} }
                }
                created.push(sKey.name);

                var sFill = addLightToComp(comp, "Studio Fill", LightType.SPOT, [cX - 500, cY - 350, -1000], [0.95, 0.95, 1.0], 65, false);
                created.push(sFill.name);

                var sTop = addLightToComp(comp, "Studio Overhead Soft", LightType.POINT, [cX, cY - 800, -100], [1.0, 1.0, 1.0], 45, false);
                created.push(sTop.name);
            }

            // 5. Sunset
            else if (preset === "sunset") {
                var sunKey = addLightToComp(comp, "Golden Sunset Key", LightType.SPOT, [cX + 800, cY - 200, -700], [1.0, 0.62, 0.22], 130, shadows);
                var sunOpts = sunKey.property("ADBE Light Options Group");
                if (sunOpts) {
                    try { sunOpts.property("ADBE Light Cone Angle").setValue(60); } catch (e) {}
                    try { sunOpts.property("ADBE Light Cone Feather 2").setValue(45); } catch (e) {}
                }
                created.push(sunKey.name);

                var twilightFill = addLightToComp(comp, "Twilight Purple Fill", LightType.POINT, [cX - 600, cY - 400, -500], [0.45, 0.35, 0.72], 55, false);
                created.push(twilightFill.name);
            }

            // 6. Moody
            else if (preset === "moody") {
                var moodySpot = addLightToComp(comp, "Moody Tungsten Spot", LightType.SPOT, [cX + 400, cY - 700, -500], [1.0, 0.85, 0.7], 95, shadows);
                var mOpts = moodySpot.property("ADBE Light Options Group");
                if (mOpts) {
                    try { mOpts.property("ADBE Light Cone Angle").setValue(40); } catch (e) {}
                    try { mOpts.property("ADBE Light Cone Feather 2").setValue(40); } catch (e) {}
                    if (shadows) { try { mOpts.property("ADBE Light Shadow Darkness").setValue(90); } catch (e) {} }
                }
                created.push(moodySpot.name);
            }

            // 7. Soft
            else if (preset === "soft") {
                var soft1 = addLightToComp(comp, "Soft Key Point", LightType.POINT, [cX + 400, cY - 300, -900], [1.0, 0.98, 0.96], 80, shadows);
                var softOpts = soft1.property("ADBE Light Options Group");
                if (softOpts && shadows) { try { softOpts.property("ADBE Light Shadow Diffusion").setValue(30); } catch (e) {} }
                created.push(soft1.name);

                var soft2 = addLightToComp(comp, "Soft Fill Point", LightType.POINT, [cX - 400, cY - 200, -900], [0.95, 0.97, 1.0], 70, false);
                created.push(soft2.name);

                var amb = addLightToComp(comp, "Ambient Wash", LightType.AMBIENT, [cX, cY, 0], [1.0, 1.0, 1.0], 25, false);
                created.push(amb.name);
            }

            else {
                throw new Error("Unknown lighting preset: '" + preset + "'. Valid presets: 'threePoint', 'dramatic', 'neon', 'studio', 'sunset', 'moody', 'soft'.");
            }

            return {
                compName: comp.name,
                preset: preset,
                shadowsEnabled: shadows,
                createdLights: created
            };
        });
    }

    function setLight(params) {
        return withUndo("Set Light Parameters", function () {
            if (!params || !params.layerRef) {
                throw new Error("layerRef is required for setLight.");
            }
            var comp = findComp(params.compRef);
            var light = findLayer(comp, params.layerRef);

            if (!(light instanceof LightLayer)) {
                throw new Error("Target layer '" + light.name + "' is not a LightLayer.");
            }

            var opts = light.property("ADBE Light Options Group");
            if (!opts) {
                throw new Error("Could not access ADBE Light Options Group on layer '" + light.name + "'.");
            }

            var applied = {};

            if (params.intensity !== undefined) {
                try { opts.property("ADBE Light Intensity").setValue(Number(params.intensity)); applied.intensity = Number(params.intensity); } catch (e) {}
            }
            if (params.color !== undefined) {
                try { opts.property("ADBE Light Color").setValue(toColor(params.color)); applied.color = params.color; } catch (e) {}
            }
            if (params.coneAngle !== undefined) {
                try {
                    opts.property("ADBE Light Cone Angle").setValue(Number(params.coneAngle));
                    applied.coneAngle = Number(params.coneAngle);
                } catch (e) { }
            }
            if (params.coneFeather !== undefined) {
                try {
                    opts.property("ADBE Light Cone Feather 2").setValue(Number(params.coneFeather));
                    applied.coneFeather = Number(params.coneFeather);
                } catch (e2) { }
            }
            if (params.castsShadows !== undefined) {
                var csProp = opts.property("ADBE Casts Shadows");
                if (csProp) {
                    try { csProp.setValue(params.castsShadows ? 1 : 0); applied.castsShadows = !!params.castsShadows; } catch (e) {}
                }
            }
            if (params.shadowDarkness !== undefined) {
                try {
                    opts.property("ADBE Light Shadow Darkness").setValue(Number(params.shadowDarkness));
                    applied.shadowDarkness = Number(params.shadowDarkness);
                } catch (e3) { }
            }
            if (params.shadowDiffusion !== undefined) {
                try {
                    opts.property("ADBE Light Shadow Diffusion").setValue(Number(params.shadowDiffusion));
                    applied.shadowDiffusion = Number(params.shadowDiffusion);
                } catch (e4) { }
            }

            return {
                lightName: light.name,
                applied: applied
            };
        });
    }

    function getAeVersionString() {
        try {
            if (typeof app !== "undefined" && app && app.version !== undefined && app.version !== null) {
                return String(app.version);
            }
        } catch (e) {}
        return "unknown";
    }

    function supportsLightSource(lightLayer) {
        if (!lightLayer) return false;
        try {
            if ("lightSource" in lightLayer && typeof lightLayer.lightSource !== "undefined") {
                return true;
            }
        } catch (eIn) {
            try {
                if (typeof lightLayer.lightSource !== "undefined") {
                    return true;
                }
            } catch (eType) {}
        }
        return false;
    }

    function addEnvironmentLight(params) {
        return withUndo("AE Bridge: ae_add_environment_light", function () {
            var comp = findComp(params ? params.compRef : null);
            var aeVer = getAeVersionString();

            // Runtime feature check for AE 24.0+ LightType.ENVIRONMENT
            if (typeof LightType === "undefined" || typeof LightType.ENVIRONMENT === "undefined") {
                throw new Error("unsupported in AE " + aeVer + ": Environment Light requires AE 24.0+ (lightSource requires AE 24.3+)");
            }

            var lightName = (params && params.name) ? String(params.name) : "Environment Light";
            var envLight = comp.layers.addLight(lightName, [comp.width / 2, comp.height / 2]);
            try {
                envLight.lightType = LightType.ENVIRONMENT;
            } catch (eEnv) {
                try { envLight.remove(); } catch (eRmEnv) {}
                throw new Error("unsupported in AE " + aeVer + ": Environment Light requires AE 24.0+ (lightSource requires AE 24.3+). Detail: " + (eEnv.message || eEnv));
            }

            var intensity = (params && params.intensity !== undefined) ? Number(params.intensity) : 100;
            var castsShadows = (params && params.castsShadows !== undefined) ? !!params.castsShadows : null;
            var opts = envLight.property("ADBE Light Options Group");
            if (opts) {
                var intProp = opts.property("ADBE Light Intensity");
                if (intProp) {
                    intProp.setValue(intensity);
                }
                if (castsShadows !== null) {
                    var csProp = opts.property("ADBE Casts Shadows");
                    if (csProp) {
                        try { csProp.setValue(castsShadows ? 1 : 0); } catch (eCs) {}
                    }
                }
            }

            var lightSourceSupported = supportsLightSource(envLight);
            var hasSourceId = !!(params && (params.sourceItemId !== undefined || params.hdriItemId !== undefined));
            var hasSourceName = !!(params && params.sourceName !== undefined && String(params.sourceName).length > 0);

            var srcItem = null;
            var srcLayer = null;
            var addedSourceLayer = false;

            if (hasSourceId || hasSourceName) {
                if (!lightSourceSupported) {
                    try { envLight.remove(); } catch (eRmLs) {}
                    throw new Error("unsupported in AE " + aeVer + ": Environment Light requires AE 24.0+ (lightSource requires AE 24.3+)");
                }

                try {
                    if (hasSourceId) {
                        var targetItemId = params.sourceItemId !== undefined ? params.sourceItemId : params.hdriItemId;
                        srcItem = findItem(targetItemId);
                        srcLayer = comp.layers.add(srcItem);
                        srcLayer.enabled = false;
                        addedSourceLayer = true;
                    } else if (hasSourceName) {
                        var reqName = String(params.sourceName);
                        try {
                            srcItem = findItem(reqName);
                        } catch (eFindItem) {
                            srcItem = null;
                        }
                        if (srcItem) {
                            srcLayer = comp.layers.add(srcItem);
                            srcLayer.enabled = false;
                            addedSourceLayer = true;
                        } else {
                            try {
                                srcLayer = findLayer(comp, { layerName: reqName });
                            } catch (eFindLayer) {
                                throw new Error("Environment light source '" + reqName + "' not found in project items or composition '" + comp.name + "'.");
                            }
                        }
                    }

                    if (srcLayer && srcLayer.threeDLayer) {
                        throw new Error("Environment light source layer '" + srcLayer.name + "' must be a 2D layer (3D layers cannot be assigned to LightLayer.lightSource).");
                    }

                    envLight.lightSource = srcLayer;
                } catch (eBind) {
                    if (addedSourceLayer && srcLayer) {
                        try { srcLayer.remove(); } catch (eRmSrc) {}
                    }
                    try { envLight.remove(); } catch (eRmLight) {}
                    throw new Error("Failed to bind environment light source: " + (eBind.message || eBind));
                }
            }

            return {
                compId: comp.id,
                compName: comp.name,
                layerIndex: envLight.index,
                lightName: envLight.name,
                lightType: "Environment",
                intensity: intensity,
                castsShadows: castsShadows,
                hdriItem: srcItem ? srcItem.name : null,
                sourceItemId: srcItem ? srcItem.id : null,
                sourceName: srcItem ? srcItem.name : (srcLayer ? srcLayer.name : null),
                sourceLayerIndex: srcLayer ? srcLayer.index : null,
                sourceLayerName: srcLayer ? srcLayer.name : null,
                lightSourceBound: !!srcLayer,
                lightSourceSupported: lightSourceSupported,
                aeVersion: aeVer
            };
        });
    }

    function lightTypeToString(lt) {
        try {
            if (typeof LightType !== "undefined") {
                if (lt === LightType.PARALLEL) return "parallel";
                if (lt === LightType.SPOT) return "spot";
                if (lt === LightType.POINT) return "point";
                if (lt === LightType.AMBIENT) return "ambient";
                if (typeof LightType.ENVIRONMENT !== "undefined" && lt === LightType.ENVIRONMENT) return "environment";
            }
        } catch (e) {}
        return "unknown";
    }

    function listLightsSummary(params) {
        var comp = findComp(params ? params.compRef : null);
        var lights = [];
        for (var i = 1; i <= comp.numLayers; i++) {
            var l = comp.layer(i);
            if (!l || !(l instanceof LightLayer)) continue;
            var intensity = 100;
            try {
                var opts = l.property("ADBE Light Options Group");
                if (opts && opts.property("ADBE Light Intensity")) {
                    intensity = Number(opts.property("ADBE Light Intensity").value);
                }
            } catch (eInt) {}
            lights.push({
                index: l.index,
                name: l.name,
                enabled: !!l.enabled,
                lightType: lightTypeToString(l.lightType),
                intensity: intensity
            });
        }
        return {
            compId: comp.id,
            compName: comp.name,
            lightCount: lights.length,
            lights: lights
        };
    }

    function scaleSceneLights(params) {
        return withUndo("AE Bridge: ae_auto_expose_3d", function () {
            if (!params || params.factor === undefined || isNaN(Number(params.factor))) {
                throw new Error("factor is required for ae_scale_scene_lights.");
            }
            var comp = findComp(params.compRef);
            var factor = Number(params.factor);
            if (factor <= 0) {
                throw new Error("factor must be positive.");
            }
            var minIntensity = (params.minIntensity !== undefined) ? Number(params.minIntensity) : 5;
            var maxIntensity = (params.maxIntensity !== undefined) ? Number(params.maxIntensity) : 1000;
            var updated = [];

            for (var i = 1; i <= comp.numLayers; i++) {
                var l = comp.layer(i);
                if (!l || !(l instanceof LightLayer) || !l.enabled) continue;
                try {
                    var opts = l.property("ADBE Light Options Group");
                    var intProp = opts ? opts.property("ADBE Light Intensity") : null;
                    if (!intProp) continue;
                    var prevVal = Number(intProp.value);
                    var nextVal = Math.round(Math.max(minIntensity, Math.min(maxIntensity, prevVal * factor)) * 10) / 10;
                    if (intProp.numKeys > 0) {
                        for (var k = 1; k <= intProp.numKeys; k++) {
                            var kv = Number(intProp.keyValue(k));
                            var nkv = Math.round(Math.max(minIntensity, Math.min(maxIntensity, kv * factor)) * 10) / 10;
                            intProp.setValueAtKey(k, nkv);
                        }
                    } else {
                        intProp.setValue(nextVal);
                    }
                    updated.push({
                        index: l.index,
                        name: l.name,
                        lightType: lightTypeToString(l.lightType),
                        previousIntensity: prevVal,
                        newIntensity: nextVal
                    });
                } catch (eSc) {}
            }

            return {
                compId: comp.id,
                compName: comp.name,
                factor: factor,
                updatedCount: updated.length,
                lights: updated
            };
        });
    }

    // Register on aeBridge.handlers
    var h = $.global.aeBridge.handlers;
    h.ae_setup_lighting = setupLighting;
    h.setupLighting = setupLighting;
    h.ae_set_light = setLight;
    h.setLight = setLight;
    h.ae_add_environment_light = addEnvironmentLight;
    h.addEnvironmentLight = addEnvironmentLight;
    h.ae_list_lights_summary = listLightsSummary;
    h.ae_scale_scene_lights = scaleSceneLights;
})();
