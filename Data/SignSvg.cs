namespace ElDriving.Data;

/// <summary>Hand-drawn SVG versions of Moroccan road signs (Vienna-convention style), 100x100 viewBox.</summary>
public static partial class SignSvg
{
    private const string Red = "#c8102e";
    private const string Blue = "#1f5fbf";
    private const string Yellow = "#f6c400";

    private const string UpArrow = "M50 16 L74 44 H58 V84 H42 V44 H26 Z";

    private static string Triangle(string inner) =>
        $"<polygon points='50,7 95,87 5,87' fill='#fff' stroke='{Red}' stroke-width='8' stroke-linejoin='round'/>{inner}";

    private static string Circle(string inner, string fill = "#fff") =>
        $"<circle cx='50' cy='50' r='44' fill='{fill}' stroke='{Red}' stroke-width='9'/>{inner}";

    private static string BlueCircle(string inner) =>
        $"<circle cx='50' cy='50' r='46' fill='{Blue}' stroke='#fff' stroke-width='3'/>{inner}";

    private static string BlueSquare(string inner) =>
        $"<rect x='5' y='5' width='90' height='90' rx='10' fill='{Blue}' stroke='#fff' stroke-width='3'/>{inner}";

    private static string Slash => $"<line x1='20' y1='20' x2='80' y2='80' stroke='{Red}' stroke-width='9'/>";

    private static string Person(double x, double y, double s, string color = "#111") =>
        $"<g transform='translate({x},{y}) scale({s})' fill='{color}' stroke='{color}' stroke-linecap='round'>" +
        "<circle cx='0' cy='-17' r='5' stroke='none'/>" +
        "<line x1='0' y1='-10' x2='-1' y2='6' stroke-width='6'/>" +
        "<line x1='-1' y1='6' x2='-8' y2='19' stroke-width='5'/>" +
        "<line x1='-1' y1='6' x2='7' y2='18' stroke-width='5'/>" +
        "<line x1='0' y1='-7' x2='-9' y2='2' stroke-width='4'/>" +
        "<line x1='0' y1='-7' x2='9' y2='0' stroke-width='4'/></g>";

    private static string Text(string t, double size, string color = "#111", double y = 50) =>
        $"<text x='50' y='{y}' text-anchor='middle' dominant-baseline='central' font-family='Arial, Helvetica, sans-serif' font-weight='800' font-size='{size}' fill='{color}'>{t}</text>";

    private static string Agglo(bool end) =>
        $"<rect x='4' y='22' width='92' height='56' rx='4' fill='#fff' stroke='{(end ? "#111" : Red)}' stroke-width='5'/>" +
        Text("المدينة", 17, "#111", 40) + Text("VILLE", 15, "#111", 62) +
        (end ? $"<line x1='10' y1='74' x2='90' y2='26' stroke='{Red}' stroke-width='7'/>" : "");

    public static string Render(string code)
    {
        string inner = code switch
        {
            // ---- priority
            "stop" => $"<polygon points='30,4 70,4 96,30 96,70 70,96 30,96 4,70 4,30' fill='{Red}' stroke='#fff' stroke-width='3'/>" + Text("STOP", 27, "#fff"),
            "yield" => $"<polygon points='5,12 95,12 50,92' fill='#fff' stroke='{Red}' stroke-width='9' stroke-linejoin='round'/>",
            "priority-road" => $"<polygon points='50,3 97,50 50,97 3,50' fill='#fff' stroke='#333' stroke-width='1.5'/><polygon points='50,16 84,50 50,84 16,50' fill='{Yellow}'/>",
            "end-priority" => $"<polygon points='50,3 97,50 50,97 3,50' fill='#fff' stroke='#333' stroke-width='1.5'/><polygon points='50,16 84,50 50,84 16,50' fill='{Yellow}'/>" +
                              "<g stroke='#222' stroke-width='3'><line x1='25' y1='65' x2='65' y2='25'/><line x1='31' y1='71' x2='71' y2='31'/><line x1='37' y1='77' x2='77' y2='37'/></g>",
            "priority-intersection" => Triangle("<rect x='45' y='34' width='10' height='44' fill='#111'/><rect x='30' y='52' width='40' height='6' fill='#111'/>"),
            "priority-oncoming" => BlueSquare($"<path d='M64 20 L80 40 H70 V82 H58 V40 H48 Z' fill='#fff'/><path d='M36 80 L20 60 H30 V18 H42 V60 H52 Z' fill='{Red}'/>"),
            "yield-oncoming" => Circle($"<path d='M64 22 L78 40 H69 V80 H59 V40 H50 Z' fill='{Red}'/><path d='M36 78 L22 60 H31 V20 H41 V60 H50 Z' fill='#111'/>"),

            // ---- danger
            "danger-generic" => Triangle(Text("!", 46, "#111", 60)),
            "danger-priority-right" => Triangle("<g stroke='#111' stroke-width='8' stroke-linecap='round'><line x1='35' y1='45' x2='65' y2='75'/><line x1='65' y1='45' x2='35' y2='75'/></g>"),
            "danger-children" => Triangle(Person(40, 64, 0.9) + Person(60, 68, 0.7)),
            "danger-pedestrians" => Triangle(Person(50, 64, 1.0)),
            "danger-bend-right" => Triangle("<path d='M40 80 V60 Q40 44 58 44' fill='none' stroke='#111' stroke-width='8'/><path d='M56 34 L68 44 L56 54 Z' fill='#111'/>"),
            "danger-bend-left" => Triangle("<g transform='translate(100,0) scale(-1,1)'><path d='M40 80 V60 Q40 44 58 44' fill='none' stroke='#111' stroke-width='8'/><path d='M56 34 L68 44 L56 54 Z' fill='#111'/></g>"),
            "danger-descent" => Triangle("<path d='M20 78 L80 78 L20 50 Z' fill='#111'/>" + Text("10%", 15, "#111", 44)),
            "danger-animals" => Triangle("<g fill='#111'><ellipse cx='50' cy='60' rx='18' ry='9'/><rect x='35' y='64' width='4' height='14'/><rect x='42' y='64' width='4' height='14'/><rect x='55' y='64' width='4' height='14'/><rect x='62' y='64' width='4' height='14'/>" +
                                         "<path d='M66 56 L76 50 L80 56 L74 62 Z'/><path d='M74 50 L72 44 M78 50 L80 44' stroke='#111' stroke-width='2'/><path d='M32 58 L26 70' stroke='#111' stroke-width='2'/></g>"),
            "danger-roundabout" => Triangle("<g fill='none' stroke='#111' stroke-width='5'><path d='M50 46 A14 14 0 0 1 63 58'/><path d='M60 72 A14 14 0 0 1 40 70'/><path d='M36 60 A14 14 0 0 1 44 47'/></g>" +
                                            "<g fill='#111'><path d='M58 55 L68 55 L63 64 Z'/><path d='M44 66 L40 76 L35 67 Z'/><path d='M40 43 L49 42 L45 51 Z'/></g>"),
            "danger-lights" => Triangle("<rect x='40' y='34' width='20' height='46' rx='5' fill='#111'/><circle cx='50' cy='43' r='5' fill='#e33'/><circle cx='50' cy='57' r='5' fill='#fb3'/><circle cx='50' cy='71' r='5' fill='#3c3'/>"),
            "danger-works" => Triangle(Person(46, 64, 0.9) + "<line x1='56' y1='58' x2='68' y2='80' stroke='#111' stroke-width='4'/><path d='M30 82 Q40 72 50 82 Z' fill='#111'/>"),
            "danger-narrow" => Triangle("<g stroke='#111' stroke-width='6' fill='none'><path d='M36 82 V70 L42 58 V40'/><path d='M64 82 V70 L58 58 V40'/></g>"),

            // ---- prohibition
            "no-entry" => $"<circle cx='50' cy='50' r='46' fill='{Red}' stroke='#fff' stroke-width='3'/><rect x='18' y='41' width='64' height='18' fill='#fff'/>",
            "speed-20" or "speed-30" or "speed-40" or "speed-50" or "speed-60" or "speed-80" or "speed-90" or "speed-100" or "speed-120"
                => Circle(Text(code[6..], code.Length > 8 ? 33 : 40)),
            "no-overtaking" => Circle($"<rect x='24' y='34' width='20' height='34' rx='5' fill='{Red}'/><rect x='56' y='34' width='20' height='34' rx='5' fill='#111'/>"),
            "no-left-turn" => Circle("<path d='M62 82 V48 Q62 36 50 36 H38' fill='none' stroke='#111' stroke-width='9'/><path d='M40 24 L24 36 L40 48 Z' fill='#111'/>" + Slash),
            "no-u-turn" => Circle("<path d='M62 80 V44 Q62 28 48 28 Q36 28 36 44 V58' fill='none' stroke='#111' stroke-width='8'/><path d='M26 56 L36 72 L46 56 Z' fill='#111'/>" + Slash),
            "no-parking" => Circle(Slash, Blue),
            "no-stopping" => Circle(Slash + $"<line x1='80' y1='20' x2='20' y2='80' stroke='{Red}' stroke-width='9'/>", Blue),
            "all-prohibited" => Circle(""),
            "no-horn" => Circle("<path d='M26 44 H38 L60 30 V70 L38 56 H26 Z' fill='#111'/>" + Slash),
            "no-trucks" => Circle("<rect x='22' y='38' width='36' height='24' fill='#111'/><rect x='60' y='44' width='16' height='18' fill='#111'/><circle cx='32' cy='66' r='5' fill='#111'/><circle cx='68' cy='66' r='5' fill='#111'/>"),

            // ---- obligation
            "turn-right-mandatory" => BlueCircle("<path d='M38 82 V52 Q38 40 50 40 H60' fill='none' stroke='#fff' stroke-width='10'/><path d='M58 26 L78 40 L58 54 Z' fill='#fff'/>"),
            "straight-mandatory" => BlueCircle($"<path d='{UpArrow}' fill='#fff'/>"),
            "keep-right" => BlueCircle("<path d='M32 30 L62 60' stroke='#fff' stroke-width='11'/><path d='M74 44 V72 H46 Z' fill='#fff'/>"),
            "roundabout-mandatory" => BlueCircle("<g fill='none' stroke='#fff' stroke-width='7'><path d='M50 26 A24 24 0 0 1 72 44'/><path d='M70 62 A24 24 0 0 1 36 70'/><path d='M28 56 A24 24 0 0 1 36 32'/></g>" +
                                                "<g fill='#fff'><path d='M66 38 L80 42 L72 54 Z'/><path d='M40 62 L30 76 L26 62 Z'/><path d='M30 28 L44 24 L42 38 Z'/></g>"),
            "min-speed-30" => BlueCircle(Text("30", 40, "#fff")),

            // ---- indication
            "one-way" => BlueSquare($"<path d='{UpArrow}' fill='#fff'/>"),
            "pedestrian-crossing" => BlueSquare("<polygon points='50,14 88,84 12,84' fill='#fff'/>" + Person(50, 62, 1.0)),
            "parking" => BlueSquare(Text("P", 64, "#fff", 53)),
            "hospital" => BlueSquare(Text("H", 62, "#fff", 53)),
            "dead-end" => BlueSquare($"<rect x='43' y='36' width='14' height='50' fill='#fff'/><rect x='26' y='18' width='48' height='16' fill='{Red}'/>"),
            "motorway" => BlueSquare("<path d='M30 86 L44 40 H56 L70 86 Z' fill='#fff'/><rect x='18' y='26' width='64' height='10' fill='#fff'/><rect x='48' y='50' width='4' height='8' fill='" + Blue + "'/><rect x='48' y='66' width='4' height='10' fill='" + Blue + "'/>"),
            "motorway-end" => BlueSquare("<path d='M30 86 L44 40 H56 L70 86 Z' fill='#fff'/><rect x='18' y='26' width='64' height='10' fill='#fff'/>") + "<line x1='12' y1='88' x2='88' y2='12' stroke='" + Red + "' stroke-width='9'/>",
            // Town entry / exit: white panel with the place name in Arabic and French (exit: barred in red).
            "agglo-start" => Agglo(false),
            "agglo-end" => Agglo(true),
            "light" => "<rect x='32' y='6' width='36' height='88' rx='10' fill='#111'/><circle cx='50' cy='24' r='10' fill='#e33'/><circle cx='50' cy='50' r='10' fill='#fb3'/><circle cx='50' cy='76' r='10' fill='#3c3'/>",
            _ => More(code) ?? Triangle(Text("?", 40, "#111", 60))
        };
        return inner;
    }
}
