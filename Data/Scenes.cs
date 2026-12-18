namespace ElDriving.Data;

/// <summary>
/// The 3D dioramas of wwwroot/js/scenes: one per lesson section, one per road sign, and the pictures drawn from them
/// (wwwroot/img/scenes, made by tools/render-illustrations.mjs).
/// </summary>
public static partial class Scenes
{
    /// <summary>Scene of each lesson section, in the order of <see cref="Lesson.Sections"/>.</summary>
    private static readonly IReadOnlyDictionary<string, string?[]> BySection = new Dictionary<string, string?[]>
    {
        ["basics"] = ["basics-code", "basics-right", "basics-documents", "basics-categories", "basics-points", "basics-fines"],
        ["signs"] = ["signs-shapes", "signs-stop", "signs-yield", "signs-priority", "signs-right", "signs-lights", "signs-oneway", "signs-narrow"],
        ["priorities"] = ["priorities-right", "priorities-stop", "priorities-roundabout", "priorities-box", "priorities-emergency", "priorities-carpark"],
        ["speed"] = ["speed-limits", "speed-stopping", "speed-gap", "speed-slow"],
        ["sharing"] = ["sharing-signal", "sharing-overtake", "sharing-obstacle", "sharing-lanes"],
        ["vulnerable"] = ["vulnerable-crossing", "vulnerable-school", "vulnerable-pavement", "vulnerable-bikes", "vulnerable-animals"],
        ["emergency"] = ["emergency-siren", "emergency-breakdown", "emergency-accident", "emergency-constat"],
        ["safety"] = ["safety-alcohol", "safety-phone", "safety-belt", "safety-fatigue", "safety-penalties"],
        ["observation"] = ["observation-look", "observation-mirrors", "observation-blind", "observation-msm", "observation-junction", "observation-drive"],
        ["motorway"] = ["motorway-enter", "motorway-speed", "motorway-join", "motorway-lanes", "motorway-forbidden", "motorway-exit"],
        ["country"] = ["country-town", "country-bend", "country-hill", "country-narrow", "country-animals"],
        ["weather"] = ["weather-lights", "weather-see", "weather-rain", "weather-fog", "weather-night"],
        ["parking"] = ["parking-stop", "parking-never", "parking-bay", "parking-parallel", "parking-moveoff"],
        ["moto-gear"] = ["moto-gear-ride", null, null, null],
        ["moto-ride"] = ["moto-ride-brake", "moto-ride-bend", "moto-ride-seen", "moto-ride-rails"],
        ["heavy"] = ["heavy-limits", "heavy-turn", null, "heavy-height"],
        ["goods"] = ["goods-load", null, null, null],
        ["passengers"] = ["passengers-stop", null, "passengers-children", null],
    };

    /// <summary>Signs whose situation a lesson scene already shows; every other sign has a scene of its own, sign-{code}.</summary>
    private static readonly IReadOnlyDictionary<string, string> SignInLesson = new Dictionary<string, string>
    {
        ["stop"] = "signs-stop", ["yield"] = "signs-yield", ["priority-road"] = "signs-priority", ["danger-priority-right"] = "signs-right",
        ["danger-children"] = "vulnerable-school", ["danger-pedestrians"] = "vulnerable-crossing", ["danger-roundabout"] = "priorities-roundabout",
        ["danger-lights"] = "signs-lights", ["danger-descent"] = "country-hill", ["danger-animals"] = "country-animals", ["danger-narrow"] = "signs-narrow",
        ["speed-30"] = "vulnerable-school", ["no-overtaking"] = "sharing-overtake", ["roundabout-mandatory"] = "priorities-roundabout",
        ["min-speed-30"] = "speed-slow", ["one-way"] = "signs-oneway", ["pedestrian-crossing"] = "vulnerable-crossing", ["parking"] = "parking-stop",
        ["motorway"] = "motorway-enter", ["agglo-end"] = "country-town",
    };

    public static string? ForSection(string lessonId, int index) =>
        BySection.TryGetValue(lessonId, out var ids) && index >= 0 && index < ids.Length ? ids[index] : null;

    /// <summary>The scene that shows a sign on the road, or null for the signs, plates and markings that have none.</summary>
    public static string? ForSign(string code) => SignInLesson.TryGetValue(code, out var id) ? id : Alone.Contains(code) ? $"sign-{code}" : null;

    private static readonly HashSet<string> Alone =
    [
        "end-priority", "priority-intersection", "priority-oncoming", "yield-oncoming", "danger-generic", "danger-bend-right", "danger-bend-left", "danger-works",
        "no-entry", "all-prohibited", "speed-40", "speed-60", "speed-100", "speed-120", "no-left-turn", "no-u-turn", "no-parking", "no-stopping", "no-horn", "no-trucks",
        "straight-mandatory", "turn-right-mandatory", "keep-right", "hospital", "dead-end", "motorway-end", "agglo-start",
    ];

    /// <summary>The picture of a scene at its telling moment, with its arrows and marks, the learner in the vehicle of the licence category.</summary>
    public static string Picture(string sceneId, string licence = "B") => PicturePath(sceneId, licence);

    /// <summary>A picture of the lesson without words or ticks: for cards, headers and the exam, where it must not give answers away.</summary>
    public static string Cover(string lessonId, string licence = "B") => PicturePath($"cover-{lessonId}", licence);

    /// <summary>
    /// The licence category whose vehicle the learner drives in a picture: the one studied for, or B where the scene keeps
    /// the car (it is about a car, or the learner is not in it). The list is <see cref="Learner"/>, kept by the render tool.
    /// </summary>
    public static string Vehicle(string name, string licence) => licence is "A" or "C" or "D" && Learner.Contains(name) ? licence : "B";

    private static string PicturePath(string name, string licence) => Vehicle(name, licence) switch
    {
        "B" => $"img/scenes/{name}.webp",
        var l => $"img/scenes/{l.ToLowerInvariant()}/{name}.webp",
    };

    /// <summary>The caption that tells the learner which vehicle in the scene is theirs.</summary>
    public static string YouAre(string language, string sceneId, string licence) => Say(language, Vehicle(sceneId, licence) switch
    {
        "A" => "Your vehicle is the red learner motorcycle with the mint ring.",
        "C" => "Your vehicle is the white learner truck with the mint ring.",
        "D" => "Your vehicle is the blue learner minibus with the mint ring.",
        _ => "Your car is the white learner car with the mint ring.",
    });

    /// <summary>The artwork of every sign, as the scenes draw it on their plates.</summary>
    public static IReadOnlyDictionary<string, string> SignArt() => Signs.All.ToDictionary(s => s.Code, s => SignSvg.Render(s.Code));

    // The few words the scene player needs, kept here rather than in the shared catalogue.
    private static readonly IReadOnlyDictionary<string, (string Fr, string Ar)> Words = new Dictionary<string, (string, string)>
    {
        ["Play"] = ("Lecture", "تشغيل"),
        ["Pause"] = ("Pause", "إيقاف مؤقت"),
        ["Start again"] = ("Recommencer", "إعادة من البداية"),
        ["Change the view"] = ("Changer de vue", "تغيير زاوية العرض"),
        ["Moment in the scene"] = ("Moment de la scène", "لحظة في المشهد"),
        ["Turn around"] = ("Tourner autour", "دوران حول المشهد"),
        ["Follow"] = ("Suivre", "متابعة"),
        ["From above"] = ("Vue de dessus", "من الأعلى"),
        ["3D scene: {0}. Drag or use the arrow keys to look around."] = ("Scène 3D : {0}. Faites glisser ou utilisez les flèches pour tourner autour.", "مشهد ثلاثي الأبعاد: {0}. اسحب أو استخدم مفاتيح الأسهم للدوران حوله."),
        ["Picture: {0}"] = ("Illustration : {0}", "رسم توضيحي: {0}"),
        ["See it on the road"] = ("Voir sur la route", "شاهده على الطريق"),
        ["Close"] = ("Fermer", "إغلاق"),
        ["Previous"] = ("Précédent", "السابق"),
        ["Next"] = ("Suivant", "التالي"),
        ["Sections of the lesson"] = ("Parties de la leçon", "أقسام الدرس"),
        ["Lessons"] = ("Leçons", "الدروس"),
        ["Road signs"] = ("Panneaux", "إشارات المرور"),
        ["Drills"] = ("Exercices", "التدريبات"),
        ["Steps"] = ("Étapes", "الخطوات"),
        ["Saved study material"] = ("Contenus enregistrés", "المحتوى المحفوظ"),
        ["Your car is the white learner car with the mint ring."] = ("Votre voiture est la voiture-école blanche entourée d'un anneau vert.", "سيارتك هي سيارة تعليم القيادة البيضاء المحاطة بحلقة خضراء."),
        ["Your vehicle is the red learner motorcycle with the mint ring."] = ("Votre véhicule est la moto-école rouge entourée d'un anneau vert.", "مركبتك هي دراجة تعليم القيادة النارية الحمراء المحاطة بحلقة خضراء."),
        ["Your vehicle is the white learner truck with the mint ring."] = ("Votre véhicule est le camion-école blanc entouré d'un anneau vert.", "مركبتك هي شاحنة تعليم القيادة البيضاء المحاطة بحلقة خضراء."),
        ["Your vehicle is the blue learner minibus with the mint ring."] = ("Votre véhicule est le minibus-école bleu entouré d'un anneau vert.", "مركبتك هي حافلة تعليم القيادة الصغيرة الزرقاء المحاطة بحلقة خضراء."),
    };

    public static string Say(string language, string text) =>
        Words.TryGetValue(text, out var w) ? language switch { "fr" => w.Fr, "ar" => w.Ar, _ => text } : text;
}
