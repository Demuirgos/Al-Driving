using System.Globalization;
using ElDriving.Data;
using Microsoft.JSInterop;

namespace ElDriving.Services;

public sealed class LocalizationService(IJSRuntime js)
{
    private const string StorageKey = "eldriving.language.v1";
    private static readonly CultureInfo EnglishCulture = CultureInfo.GetCultureInfo("en-MA");
    private static readonly CultureInfo FrenchCulture = CultureInfo.GetCultureInfo("fr-MA");
    private static readonly CultureInfo ArabicCulture = CultureInfo.GetCultureInfo("ar-MA");

    private static readonly IReadOnlyDictionary<string, string> French = new Dictionary<string, string>
    {
        ["Learning progress"] = "Progression",
        ["Accessibility settings"] = "Paramètres d'accessibilité",
        ["Settings"] = "Paramètres",
        ["Signs"] = "Panneaux",
        ["Drills"] = "Exercices",
        ["Live drive"] = "Conduite",
        ["Sections"] = "Rubriques",
        ["Home"] = "Accueil",
        ["Learn"] = "Apprendre",
        ["Practice"] = "S'entraîner",
        ["Drive"] = "Conduire",
        ["Exam"] = "Examen",
        ["Loading your progress…"] = "Chargement de votre progression…",
        ["ElDriving is an independent learning aid that runs entirely in your browser: your progress never leaves this device."] = "ElDriving est un outil d'apprentissage indépendant qui fonctionne dans votre navigateur : votre progression reste sur cet appareil.",
        ["It is not affiliated with NARSA; always check the official Highway Code (Law 52-05) for legal details."] = "ElDriving n'est pas affilié à la NARSA. Consultez toujours le Code de la route officiel (loi 52-05) pour les règles juridiques.",
        ["Lessons"] = "Leçons",
        ["Mock exam"] = "Examen blanc",
        ["Saved"] = "Enregistrés",
        ["Review"] = "Révision",
        ["Progress"] = "Progression",
        ["Personalize · Display and motion"] = "Personnaliser · Affichage et animations",
        ["Adjust how the app looks and moves. These preferences are saved in this browser."] = "Personnalisez l'affichage et les animations. Ces préférences sont enregistrées dans ce navigateur.",
        ["Loading accessibility preferences…"] = "Chargement des préférences d'accessibilité…",
        ["Accessibility preferences"] = "Préférences d'accessibilité",
        ["Text size"] = "Taille du texte",
        ["Default"] = "Par défaut",
        ["Larger"] = "Plus grand",
        ["Largest"] = "Très grand",
        ["Larger text also increases spacing where the layout allows."] = "Le texte plus grand augmente aussi l'espacement lorsque la mise en page le permet.",
        ["High contrast"] = "Contraste élevé",
        ["Increase contrast between text, surfaces, and borders."] = "Augmenter le contraste du texte, des surfaces et des bordures.",
        ["Reduce motion"] = "Réduire les animations",
        ["Limit decorative transitions and animations."] = "Limiter les transitions et animations décoratives.",
        ["Reset display settings"] = "Réinitialiser l'affichage",
        ["Language"] = "Langue",
        ["Choose the language used for learning content and controls."] = "Choisissez la langue des leçons et des commandes.",
        ["English"] = "Anglais",
        ["French"] = "Français",
        ["Arabic"] = "Arabe",
        ["Language saved on this device."] = "Langue enregistrée sur cet appareil.",
        ["Language applies for this visit, but could not be saved in browser storage."] = "La langue s'applique pour cette visite, mais n'a pas pu être enregistrée dans le navigateur.",
        ["Browser storage is unavailable; changes will apply only until you leave or reload."] = "Le stockage du navigateur est indisponible ; les changements ne dureront que jusqu'à votre départ ou au rechargement.",
        ["Accessibility preferences could not be loaded. Defaults are active for this visit."] = "Impossible de charger les préférences d'accessibilité. Les valeurs par défaut sont appliquées pour cette visite.",
        ["Accessibility settings — ElDriving"] = "Paramètres d'accessibilité — ElDriving",
        ["Preferences saved on this device."] = "Préférences enregistrées sur cet appareil.",
        ["Preferences apply for this visit, but could not be saved in browser storage."] = "Les préférences s'appliquent pour cette visite, mais n'ont pas pu être enregistrées dans le navigateur."
    };

    private static readonly IReadOnlyDictionary<string, string> Arabic = new Dictionary<string, string>
    {
        ["Learning progress"] = "التقدم في التعلم",
        ["Accessibility settings"] = "إعدادات إمكانية الوصول",
        ["Settings"] = "الإعدادات",
        ["Signs"] = "الإشارات",
        ["Drills"] = "التدريبات",
        ["Live drive"] = "القيادة المباشرة",
        ["Sections"] = "الأقسام",
        ["Home"] = "الرئيسية",
        ["Learn"] = "التعلم",
        ["Practice"] = "التدريب",
        ["Drive"] = "القيادة",
        ["Exam"] = "الامتحان",
        ["Loading your progress…"] = "جارٍ تحميل تقدمك…",
        ["ElDriving is an independent learning aid that runs entirely in your browser: your progress never leaves this device."] = "إل درايفينغ أداة تعليمية مستقلة تعمل بالكامل في متصفحك، ولا تغادر بيانات تقدمك هذا الجهاز.",
        ["It is not affiliated with NARSA; always check the official Highway Code (Law 52-05) for legal details."] = "لا تتبع إل درايفينغ الوكالة الوطنية للسلامة الطرقية. راجع دائماً مدونة السير الرسمية (القانون 52-05) للتفاصيل القانونية.",
        ["Lessons"] = "الدروس",
        ["Mock exam"] = "امتحان تجريبي",
        ["Saved"] = "المحفوظات",
        ["Review"] = "المراجعة",
        ["Progress"] = "التقدم",
        ["Accessibility settings — ElDriving"] = "إعدادات إمكانية الوصول — إل درايفينغ",
        ["Personalize · Display and motion"] = "التخصيص · العرض والحركة",
        ["Adjust how the app looks and moves. These preferences are saved in this browser."] = "خصص مظهر التطبيق وحركته. تُحفظ هذه التفضيلات في هذا المتصفح.",
        ["Loading accessibility preferences…"] = "جارٍ تحميل تفضيلات إمكانية الوصول…",
        ["Accessibility preferences"] = "تفضيلات إمكانية الوصول",
        ["Text size"] = "حجم النص",
        ["Default"] = "افتراضي",
        ["Larger"] = "أكبر",
        ["Largest"] = "الأكبر",
        ["Larger text also increases spacing where the layout allows."] = "يزيد النص الأكبر المسافات أيضاً حيثما يسمح تخطيط الصفحة.",
        ["High contrast"] = "تباين عالٍ",
        ["Increase contrast between text, surfaces, and borders."] = "زيادة التباين بين النصوص والخلفيات والحدود.",
        ["Reduce motion"] = "تقليل الحركة",
        ["Limit decorative transitions and animations."] = "الحد من الانتقالات والحركات الزخرفية.",
        ["Reset display settings"] = "إعادة ضبط إعدادات العرض",
        ["Language"] = "اللغة",
        ["Choose the language used for learning content and controls."] = "اختر لغة محتوى التعلم وعناصر التحكم.",
        ["English"] = "الإنجليزية",
        ["French"] = "الفرنسية",
        ["Arabic"] = "العربية",
        ["Language saved on this device."] = "حُفظت اللغة على هذا الجهاز.",
        ["Language applies for this visit, but could not be saved in browser storage."] = "ستُستخدم اللغة في هذه الزيارة، لكن تعذر حفظها في تخزين المتصفح.",
        ["Browser storage is unavailable; changes will apply only until you leave or reload."] = "تخزين المتصفح غير متاح؛ ستُطبق التغييرات حتى مغادرة الصفحة أو إعادة تحميلها فقط.",
        ["Accessibility preferences could not be loaded. Defaults are active for this visit."] = "تعذر تحميل تفضيلات إمكانية الوصول. تُستخدم الإعدادات الافتراضية في هذه الزيارة.",
        ["Preferences saved on this device."] = "حُفظت التفضيلات على هذا الجهاز.",
        ["Preferences apply for this visit, but could not be saved in browser storage."] = "تُطبق التفضيلات في هذه الزيارة، لكن تعذر حفظها في تخزين المتصفح."
    };

    public string CurrentLanguage { get; private set; } = "en";
    public bool StorageAvailable { get; private set; } = true;
    public bool IsRightToLeft => CurrentLanguage == "ar";
    public event Action? Changed;

    public string Translate(string source)
    {
        var translations = CurrentLanguage switch
        {
            "fr" => French,
            "ar" => Arabic,
            _ => null
        };
        if (translations is not null && translations.TryGetValue(source, out var translation))
            return translation;
        return LocalizationUiCatalog.Translate(CurrentLanguage, source) ?? LocalizationGuided.Translate(CurrentLanguage, source) ?? LocalizationTrip.Translate(CurrentLanguage, source)
            ?? LocalizationStudy.Translate(CurrentLanguage, source) ?? LocalizationFeatures.Translate(CurrentLanguage, source) ?? LocalizationChecks.Translate(CurrentLanguage, source)
            ?? LocalizationExaminer.Translate(CurrentLanguage, source, Translate) ?? LocalizationDrive.Translate(CurrentLanguage, source)
            ?? LocalizationControllers.Translate(CurrentLanguage, source)
            ?? ContentText.Translate(CurrentLanguage, source) ?? source;
    }

    public string SignName(SignInfo sign) =>
        CurrentLanguage == "fr" ? sign.French : Translate(sign.Name);

    public string Format(string source, params object?[] arguments) =>
        string.Format(CultureInfo.CurrentCulture, Translate(source), arguments);

    public async Task LoadAsync()
    {
        try
        {
            var storedLanguage = await js.InvokeAsync<string?>("localStorage.getItem", StorageKey);
            CurrentLanguage = IsSupported(storedLanguage) ? storedLanguage! : "en";
        }
        catch (JSException)
        {
            StorageAvailable = false;
        }

        ApplyCulture();
        await js.InvokeVoidAsync("elDrivingLocalization.apply", CurrentLanguage);
    }

    public async Task<bool> SetLanguageAsync(string language)
    {
        if (!IsSupported(language)) throw new ArgumentOutOfRangeException(nameof(language));

        CurrentLanguage = language;
        ApplyCulture();
        try
        {
            await js.InvokeVoidAsync("localStorage.setItem", StorageKey, language);
            StorageAvailable = true;
        }
        catch (JSException)
        {
            StorageAvailable = false;
        }

        await js.InvokeVoidAsync("elDrivingLocalization.apply", CurrentLanguage);
        Changed?.Invoke();
        return StorageAvailable;
    }

    private static bool IsSupported(string? language) => language is "en" or "fr" or "ar";

    private void ApplyCulture()
    {
        var culture = CurrentLanguage switch
        {
            "fr" => FrenchCulture,
            "ar" => ArabicCulture,
            _ => EnglishCulture
        };
        CultureInfo.DefaultThreadCurrentCulture = culture;
        CultureInfo.DefaultThreadCurrentUICulture = culture;
        CultureInfo.CurrentCulture = culture;
        CultureInfo.CurrentUICulture = culture;
    }
}
