// Visual Preview, Frame Capture, and Playhead Controls for AE Bridge

(function () {
    if (!$.global.aeBridge) {
        throw new Error("aeBridge not initialized before loading preview.jsx");
    }

    function readProjectColorSettings() {
        var ws = "";
        try { ws = app.project.workingSpace || ""; } catch (eWs) {}
        var wg = 2.2;
        try { if (app.project.workingGamma) wg = app.project.workingGamma; } catch (eWg) {}
        var linWs = false;
        try { linWs = !!app.project.linearizeWorkingSpace; } catch (eLw) {}
        var linBlend = false;
        try { linBlend = !!app.project.linearBlending; } catch (eLb) {}
        return {
            bitsPerChannel: app.project.bitsPerChannel || 8,
            workingSpace: ws || "None",
            workingGamma: wg,
            linearizeWorkingSpace: linWs,
            linearBlending: linBlend,
            aeVersion: app.version || ""
        };
    }

    function renderFrameToFile(comp, time, targetFile) {
        var cleanTarget = new File(cleanPath(targetFile.fsName || targetFile));

        // v2.2: Capture strictly via comp.saveFrameToPng with NO Render Queue fallback.
        // Silent Render Queue fallback is forbidden because it blocks AE and triggers unconsented renders.
        if (typeof comp.saveFrameToPng !== "function") {
            throw new Error(
                "comp.saveFrameToPng is unavailable in this After Effects version. Silent Render Queue fallback is disabled in v2.2."
            );
        }

        try {
            comp.saveFrameToPng(time, cleanTarget);
            return {
                method: "saveFrameToPng",
                filePath: cleanPath(cleanTarget.fsName)
            };
        } catch (eSave) {
            throw new Error(
                "Frame capture via saveFrameToPng failed (" +
                (eSave && eSave.message ? eSave.message : String(eSave)) +
                "). Silent Render Queue fallback is disabled in v2.2."
            );
        }
    }

    // 1. ae_preview_frame / captureFrame
    function captureFrame(params) {
        if (!params || !params.outputPath) {
            throw new Error("outputPath is required for frame capture.");
        }

        var comp = findComp(params.compRef);
        var time = (params.time !== undefined && !isNaN(Number(params.time)))
            ? Number(params.time)
            : comp.time;

        time = Math.max(0, Math.min(comp.duration, time));
        var targetFile = new File(cleanPath(params.outputPath));

        var captureResult = renderFrameToFile(comp, time, targetFile);
        var resFactor = [1, 1];
        try {
            if (comp.resolutionFactor && comp.resolutionFactor.length === 2) {
                resFactor = [comp.resolutionFactor[0], comp.resolutionFactor[1]];
            }
        } catch (eRes) {}

        return {
            compName: comp.name,
            compId: comp.id,
            time: time,
            width: comp.width,
            height: comp.height,
            resolutionFactor: resFactor,
            colorSettings: readProjectColorSettings(),
            outputPath: captureResult.filePath,
            method: captureResult.method
        };
    }

    // 2. ae_preview_layer_isolated / captureLayerIsolated
    function captureLayerIsolated(params) {
        if (!params || !params.outputPath) {
            throw new Error("outputPath is required for isolated layer preview.");
        }
        if (!params.layerRef) {
            throw new Error("layerRef is required for isolated layer preview.");
        }

        var comp = findComp(params.compRef);
        var targetLayer = findLayer(comp, params.layerRef);
        var time = (params.time !== undefined && !isNaN(Number(params.time)))
            ? Number(params.time)
            : comp.time;
        time = Math.max(0, Math.min(comp.duration, time));

        var targetFile = new File(cleanPath(params.outputPath));

        // Save existing solo states for exact restoration in try/finally
        var prevSolos = [];
        for (var i = 1; i <= comp.numLayers; i++) {
            prevSolos.push(comp.layer(i).solo);
            comp.layer(i).solo = false;
        }

        var captureResult = null;
        try {
            targetLayer.solo = true;
            captureResult = renderFrameToFile(comp, time, targetFile);
        } finally {
            for (var j = 1; j <= comp.numLayers; j++) {
                comp.layer(j).solo = prevSolos[j - 1];
            }
        }

        return {
            compName: comp.name,
            compId: comp.id,
            layerName: targetLayer.name,
            layerIndex: targetLayer.index,
            time: time,
            width: comp.width,
            height: comp.height,
            colorSettings: readProjectColorSettings(),
            outputPath: captureResult.filePath,
            method: captureResult.method
        };
    }

    // 3. ae_set_preview_time / setPreviewTime
    function setPreviewTime(params) {
        if (!params || params.time === undefined || isNaN(Number(params.time))) {
            throw new Error("time parameter (number in seconds) is required for setPreviewTime.");
        }

        var comp = findComp(params.compRef);
        var newTime = Math.max(0, Math.min(comp.duration, Number(params.time)));
        comp.time = newTime;

        return {
            compName: comp.name,
            compId: comp.id,
            time: comp.time,
            duration: comp.duration
        };
    }

    // Register handlers
    var h = $.global.aeBridge.handlers;
    h.ae_preview_frame = captureFrame;
    h.captureFrame = captureFrame;
    h.ae_preview_layer_isolated = captureLayerIsolated;
    h.captureLayerIsolated = captureLayerIsolated;
    h.ae_set_preview_time = setPreviewTime;
    h.setPreviewTime = setPreviewTime;
})();
