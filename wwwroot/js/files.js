// Hands the learner a text file to keep (the progress backup).
window.elDrivingFiles = {
    download(name, text) {
        const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
        const link = Object.assign(document.createElement("a"), { href: url, download: name });
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
    }
};
