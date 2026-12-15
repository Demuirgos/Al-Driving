(() => {
    const apply = (language) => {
        const code = language === "fr" || language === "ar" ? language : "en";
        document.documentElement.lang = code === "ar" ? "ar-MA" : code === "fr" ? "fr-MA" : "en";
        document.documentElement.dir = code === "ar" ? "rtl" : "ltr";
        document.documentElement.dataset.language = code;
    };

    window.elDrivingLocalization = { apply };
    try {
        apply(localStorage.getItem("eldriving.language.v1"));
    } catch (error) {
        console.error("ElDriving could not read the saved language.", error);
        apply("en");
    }
})();
