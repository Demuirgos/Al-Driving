// Hands the learner a file to keep (the progress backup, a shared drive), or to send from the phone's share sheet.
window.elDrivingFiles = {
    download(name, text) {
        this.save(name, new Blob([text], { type: "application/json" }));
    },

    /** Saves bytes (a Uint8Array from .NET) under that name. */
    downloadBytes(name, bytes, type) {
        this.save(name, new Blob([bytes], { type: type || "application/octet-stream" }));
    },

    /** True when the device can hand a file to another app (WhatsApp, mail…). */
    canShareFiles() {
        try {
            return !!navigator.canShare && navigator.canShare({ files: [new File([""], "x.eldrive", { type: "application/octet-stream" })] });
        } catch { return false; }
    },

    /**
     * Opens the share sheet with the file. Returns "shared", "cancelled", or "unsupported" (then the caller downloads it).
     * The file goes as application/octet-stream: share targets refuse types they do not know.
     */
    async shareBytes(name, bytes, title, text) {
        const file = new File([bytes], name, { type: "application/octet-stream" });
        if (!navigator.canShare || !navigator.canShare({ files: [file] })) return "unsupported";
        try {
            await navigator.share({ files: [file], title, text });
            return "shared";
        } catch (e) {
            return e && e.name === "AbortError" ? "cancelled" : "unsupported";
        }
    },

    save(name, blob) {
        const url = URL.createObjectURL(blob);
        const link = Object.assign(document.createElement("a"), { href: url, download: name });
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
    }
};
