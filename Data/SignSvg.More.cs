namespace ElDriving.Data;

// Drawings for the signs of Signs.More.cs: more danger, prohibition and obligation signs, direction signs,
// plates, road markings (seen from above on a patch of tarmac) and the yellow temporary signs of road works.
public static partial class SignSvg
{
    private const string Green = "#1d7a3a";
    private const string Tarmac = "#4a4d52";

    private static string Yellow3(string inner) =>
        $"<polygon points='50,7 95,87 5,87' fill='{Yellow}' stroke='{Red}' stroke-width='8' stroke-linejoin='round'/>{inner}";

    private static string Bike(double x, double y, double s, string c = "#111") =>
        $"<g transform='translate({x},{y}) scale({s})' fill='none' stroke='{c}' stroke-width='3.5' stroke-linecap='round'>" +
        "<circle cx='-13' cy='6' r='8'/><circle cx='13' cy='6' r='8'/><path d='M-13 6 L-4 -8 H9 L13 6 M-4 -8 L1 6 L9 -8 M-6 -12 H-1 M9 -8 L7 -13 H12'/></g>";

    private static string Moto(double x, double y, double s, string c = "#111") =>
        $"<g transform='translate({x},{y}) scale({s})'><circle cx='-14' cy='7' r='7' fill='none' stroke='{c}' stroke-width='4'/><circle cx='14' cy='7' r='7' fill='none' stroke='{c}' stroke-width='4'/>" +
        $"<path d='M-14 7 L-4 -4 H8 L14 7 Z M6 -4 L10 -12 H15' fill='{c}' stroke='{c}' stroke-width='3' stroke-linejoin='round'/></g>";

    private static string CarSide(double x, double y, double s, string c = "#111") =>
        $"<g transform='translate({x},{y}) scale({s})' fill='{c}'><path d='M-22 4 V-3 Q-21 -7 -16 -7 L-10 -15 H9 L16 -7 Q22 -6 22 -1 V4 Z'/><circle cx='-12' cy='5' r='5'/><circle cx='12' cy='5' r='5'/></g>";

    private static string TruckSide(double x, double y, double s, string c = "#111") =>
        $"<g transform='translate({x},{y}) scale({s})' fill='{c}'><rect x='-24' y='-16' width='32' height='20'/><path d='M10 4 V-10 H18 L24 -2 V4 Z'/><circle cx='-14' cy='6' r='5'/><circle cx='16' cy='6' r='5'/></g>";

    private static string BusSide(double x, double y, double s, string c = "#111", string glass = "#fff") =>
        $"<g transform='translate({x},{y}) scale({s})'><rect x='-26' y='-16' width='52' height='22' rx='3' fill='{c}'/>" +
        $"<g fill='{glass}'><rect x='-22' y='-12' width='9' height='7'/><rect x='-10' y='-12' width='9' height='7'/><rect x='2' y='-12' width='9' height='7'/><rect x='14' y='-12' width='9' height='7'/></g>" +
        $"<circle cx='-15' cy='7' r='5' fill='{c}'/><circle cx='15' cy='7' r='5' fill='{c}'/></g>";

    private static string Grey(string inner) => $"<circle cx='50' cy='50' r='44' fill='#fff' stroke='#222' stroke-width='3'/>{inner}" +
        "<g stroke='#555' stroke-width='3'><line x1='22' y1='78' x2='78' y2='22'/><line x1='28' y1='84' x2='84' y2='28'/><line x1='16' y1='72' x2='72' y2='16'/></g>";

    private static string Road(string inner) => $"<rect x='4' y='4' width='92' height='92' rx='6' fill='{Tarmac}'/>{inner}";

    private static string Plate(string inner) => $"<rect x='4' y='26' width='92' height='48' rx='5' fill='#fff' stroke='#111' stroke-width='4'/>{inner}";

    private static string Fence => "<g fill='#111'><rect x='26' y='54' width='48' height='6'/><rect x='26' y='68' width='48' height='6'/><rect x='30' y='48' width='5' height='32'/><rect x='47' y='48' width='5' height='32'/><rect x='64' y='48' width='5' height='32'/></g>";

    private static string Train => "<g fill='#111'><rect x='30' y='54' width='34' height='18'/><rect x='54' y='42' width='14' height='30'/><rect x='34' y='44' width='8' height='10'/><rect x='26' y='72' width='46' height='4'/><circle cx='38' cy='78' r='4'/><circle cx='60' cy='78' r='4'/></g>";

    private static string? More(string code) => code switch
    {
        // ---- danger
        "danger-bend-double" => Triangle("<path d='M42 82 V70 Q42 62 50 58 Q58 54 58 46 V40' fill='none' stroke='#111' stroke-width='7'/><path d='M48 42 L58 28 L68 42 Z' fill='#111'/>"),
        "danger-slippery" => Triangle(CarSide(50, 52, 0.75) + "<g fill='none' stroke='#111' stroke-width='3.5'><path d='M32 80 Q38 70 34 62'/><path d='M66 80 Q60 70 64 62'/></g>"),
        "danger-falling-rocks" => Triangle("<path d='M18 82 L50 30 L50 82 Z' fill='#111'/><g fill='#111'><circle cx='62' cy='52' r='5'/><circle cx='70' cy='66' r='4'/><circle cx='60' cy='76' r='5'/><circle cx='74' cy='80' r='3'/></g>"),
        "danger-level-crossing-barrier" => Triangle(Fence),
        "danger-level-crossing" => Triangle(Train),
        "level-crossing-cross" => $"<g stroke='#111' stroke-width='16' stroke-linecap='butt'><line x1='10' y1='22' x2='90' y2='78'/><line x1='90' y1='22' x2='10' y2='78'/></g>" +
                                  $"<g stroke='{Red}' stroke-width='12'><line x1='10' y1='22' x2='90' y2='78' stroke-dasharray='14 10'/><line x1='90' y1='22' x2='10' y2='78' stroke-dasharray='14 10'/></g>",
        "danger-tram" => Triangle("<g fill='#111'><rect x='28' y='44' width='44' height='28' rx='4'/><rect x='26' y='74' width='48' height='4'/><path d='M50 44 L44 34 H56 Z M44 34 H56' stroke='#111' stroke-width='2'/></g><g fill='#fff'><rect x='32' y='48' width='10' height='9'/><rect x='45' y='48' width='10' height='9'/><rect x='58' y='48' width='10' height='9'/></g>"),
        "danger-cyclists" => Triangle(Bike(50, 64, 0.95)),
        "danger-side-wind" => Triangle("<g fill='none' stroke='#111' stroke-width='4' stroke-linecap='round'><path d='M26 50 H58 Q68 50 68 42'/><path d='M26 62 H66'/><path d='M26 74 H58 Q68 74 68 82'/></g>"),
        "danger-two-way" => Triangle($"<path d='M40 82 V48 H34 L42 36 L50 48 H44 V82 Z' fill='#111'/><path d='M60 36 V70 H66 L58 82 L50 70 H56 V36 Z' fill='#111'/>"),
        "danger-bumps" => Triangle("<path d='M20 78 H34 Q42 58 50 78 Q58 58 66 78 H80' fill='none' stroke='#111' stroke-width='7'/>"),
        "danger-gravel" => Triangle(CarSide(42, 70, 0.6) + "<g fill='#111'><circle cx='62' cy='60' r='3'/><circle cx='70' cy='52' r='2.5'/><circle cx='68' cy='68' r='3'/><circle cx='76' cy='62' r='2'/><circle cx='58' cy='48' r='2'/></g>"),
        "danger-steep-climb" => Triangle("<path d='M20 78 L80 78 L80 50 Z' fill='#111'/>" + Text("10%", 15, "#111", 44)),
        "danger-quay" => Triangle(CarSide(42, 52, 0.7) + "<path d='M22 64 H56 V82' fill='none' stroke='#111' stroke-width='5'/><path d='M58 76 Q64 70 70 76 Q76 82 82 76' fill='none' stroke='#111' stroke-width='3.5'/>"),
        "danger-narrow-right" => Triangle("<g stroke='#111' stroke-width='6' fill='none'><path d='M38 82 V40'/><path d='M64 82 V70 L56 58 V40'/></g>"),

        // ---- prohibition
        "no-right-turn" => Circle("<path d='M38 82 V48 Q38 36 50 36 H62' fill='none' stroke='#111' stroke-width='9'/><path d='M60 24 L76 36 L60 48 Z' fill='#111'/>" + "<line x1='80' y1='20' x2='20' y2='80' stroke='" + Red + "' stroke-width='9'/>"),
        "no-overtaking-trucks" => Circle(TruckSide(34, 56, 0.6, Red) + CarSide(68, 56, 0.6)),
        "max-height" => Circle("<path d='M50 14 L42 24 H58 Z M50 86 L42 76 H58 Z' fill='#111'/>" + Text("3.5m", 22, "#111", 51)),
        "max-width" => Circle("<path d='M14 50 L24 42 V58 Z M86 50 L76 42 V58 Z' fill='#111'/>" + Text("2m", 26, "#111", 51)),
        "max-weight" => Circle(Text("10t", 32, "#111", 51)),
        "no-pedestrians" => Circle(Person(50, 54, 1.1) + Slash),
        "no-bicycles" => Circle(Bike(50, 50, 1.05)),
        "no-motorcycles" => Circle(Moto(50, 50, 1.05)),
        "no-motor-vehicles" => Circle(CarSide(50, 38, 0.8) + Moto(50, 66, 0.75)),
        "end-restrictions" => "<circle cx='50' cy='50' r='44' fill='#fff' stroke='#222' stroke-width='3'/><g stroke='#444' stroke-width='3'><line x1='22' y1='78' x2='78' y2='22'/><line x1='28' y1='84' x2='84' y2='28'/><line x1='16' y1='72' x2='72' y2='16'/><line x1='34' y1='88' x2='88' y2='34'/><line x1='12' y1='66' x2='66' y2='12'/></g>",
        "end-speed-60" => Grey(Text("60", 40, "#555")),
        "end-no-overtaking" => Grey("<rect x='24' y='34' width='20' height='34' rx='5' fill='#777'/><rect x='56' y='34' width='20' height='34' rx='5' fill='#777'/>"),

        // ---- obligation
        "turn-left-mandatory" => BlueCircle("<g transform='translate(100,0) scale(-1,1)'><path d='M38 82 V52 Q38 40 50 40 H60' fill='none' stroke='#fff' stroke-width='10'/><path d='M58 26 L78 40 L58 54 Z' fill='#fff'/></g>"),
        "straight-or-right" => BlueCircle("<path d='M40 86 V30' stroke='#fff' stroke-width='9'/><path d='M28 32 L40 14 L52 32 Z' fill='#fff'/><path d='M40 62 Q40 50 54 50 H62' fill='none' stroke='#fff' stroke-width='9'/><path d='M60 38 L78 50 L60 62 Z' fill='#fff'/>"),
        "keep-left" => BlueCircle("<g transform='translate(100,0) scale(-1,1)'><path d='M32 30 L62 60' stroke='#fff' stroke-width='11'/><path d='M74 44 V72 H46 Z' fill='#fff'/></g>"),
        "cycle-path" => BlueCircle(Bike(50, 50, 1.05, "#fff")),
        "footpath" => BlueCircle(Person(50, 54, 1.15, "#fff")),

        // ---- information
        "bus-stop" => BlueSquare(BusSide(50, 50, 1.2, "#fff", Blue)),
        "bus-lane" => BlueSquare("<rect x='14' y='12' width='5' height='76' fill='#fff'/><rect x='81' y='12' width='5' height='76' fill='#fff'/>" + Text("BUS", 22, "#fff", 30) + BusSide(50, 66, 0.95, "#fff", Blue)),
        "cycle-lane" => BlueSquare(Bike(50, 50, 1.1, "#fff")),
        "tunnel" => BlueSquare("<path d='M14 84 V52 Q14 18 50 18 Q86 18 86 52 V84 H70 V56 Q70 34 50 34 Q30 34 30 56 V84 Z' fill='#fff'/><path d='M50 84 V40' stroke='#fff' stroke-width='3' stroke-dasharray='6 5'/>"),
        "fuel" => BlueSquare("<rect x='14' y='14' width='72' height='72' rx='4' fill='#fff'/><g fill='#111'><rect x='32' y='30' width='26' height='46' rx='3'/><rect x='28' y='74' width='34' height='6'/><path d='M58 40 H66 V64 Q66 70 70 70 Q74 70 74 64 V44 L68 36' fill='none' stroke='#111' stroke-width='4'/></g><rect x='36' y='36' width='18' height='12' fill='#fff'/>"),
        "toll" => BlueSquare(Text("الأداء", 21, "#fff", 30) + Text("PÉAGE", 19, "#fff", 52) +
                             "<g fill='#fff'><rect x='16' y='66' width='68' height='5'/><rect x='22' y='71' width='8' height='15'/><rect x='46' y='71' width='8' height='15'/><rect x='70' y='71' width='8' height='15'/></g>"),
        "speed-camera" => BlueSquare("<rect x='14' y='14' width='72' height='72' rx='4' fill='#fff'/><g fill='#111'><rect x='24' y='34' width='38' height='26' rx='3'/><path d='M62 40 L76 33 V61 L62 54 Z'/><rect x='40' y='60' width='6' height='20'/><rect x='32' y='78' width='22' height='4'/></g>" +
                                     "<circle cx='36' cy='47' r='7' fill='#fff'/><circle cx='36' cy='47' r='3.5' fill='#111'/><path d='M20 26 Q14 47 20 68' fill='none' stroke='#111' stroke-width='3'/>"),
        "residential-zone" => BlueSquare("<rect x='12' y='12' width='76' height='76' fill='#fff'/><g fill='#111'><path d='M58 36 L72 26 L86 36 V58 H58 Z' transform='translate(-6,0)'/></g>" + Person(34, 52, 0.8) + Person(48, 60, 0.55) + CarSide(66, 76, 0.42)),
        "end-residential" => BlueSquare("<rect x='12' y='12' width='76' height='76' fill='#fff'/><g fill='#111'><path d='M58 36 L72 26 L86 36 V58 H58 Z' transform='translate(-6,0)'/></g>" + Person(34, 52, 0.8) + Person(48, 60, 0.55)) +
                             $"<line x1='12' y1='88' x2='88' y2='12' stroke='{Red}' stroke-width='8'/>",

        // ---- direction
        "dir-advance" => BlueSquare("<path d='M50 86 V46' stroke='#fff' stroke-width='9'/><path d='M50 54 H24' stroke='#fff' stroke-width='9'/><path d='M50 54 H76' stroke='#fff' stroke-width='9'/><path d='M38 30 L50 12 L62 30 Z M26 44 L10 54 L26 64 Z M74 44 L90 54 L74 64 Z' fill='#fff'/>"),
        "dir-confirm" => $"<rect x='4' y='14' width='92' height='72' rx='5' fill='{Blue}' stroke='#fff' stroke-width='3'/>" +
                         "<g font-family='Arial, Helvetica, sans-serif' font-weight='700' font-size='15' fill='#fff'><text x='12' y='38'>A</text><text x='88' y='38' text-anchor='end'>12</text><text x='12' y='58'>B</text><text x='88' y='58' text-anchor='end'>47</text><text x='12' y='78'>C</text><text x='88' y='78' text-anchor='end'>95</text></g>",
        "dir-motorway" => $"<rect x='4' y='18' width='92' height='64' rx='5' fill='{Green}' stroke='#fff' stroke-width='3'/>" +
                          "<path d='M34 76 L42 40 H50 L58 76 Z' fill='#fff' transform='translate(-8,0)'/><rect x='18' y='30' width='48' height='6' fill='#fff'/><path d='M66 58 H80 M74 50 L84 58 L74 66' fill='none' stroke='#fff' stroke-width='5'/>",

        // ---- plates (shown on their own, as fixed under a sign)
        "panel-distance" => Plate(Text("150 m", 26)),
        "panel-extent" => Plate("<path d='M16 50 L26 40 V60 Z M84 50 L74 40 V60 Z' fill='#111'/><rect x='24' y='48' width='52' height='4' fill='#111'/>" + Text("2 km", 15, "#111", 38)),
        "panel-except" => Plate(Text("SAUF", 16, "#111", 40) + Text("RIVERAINS", 14, "#111", 60)),
        "panel-stop-ahead" => Plate($"<polygon points='18,36 26,36 32,42 32,58 26,64 18,64 12,58 12,42' fill='{Red}'/>" + "<text x='60' y='51' text-anchor='middle' dominant-baseline='central' font-family='Arial, Helvetica, sans-serif' font-weight='800' font-size='22' fill='#111'>150 m</text>"),
        "panel-hours" => Plate(Text("8h–18h", 24)),

        // ---- road markings, from above
        "mark-continuous" => Road("<rect x='47' y='4' width='6' height='92' fill='#fff'/>"),
        "mark-dashed" => Road("<g fill='#fff'><rect x='47' y='6' width='6' height='18'/><rect x='47' y='40' width='6' height='18'/><rect x='47' y='74' width='6' height='18'/></g>"),
        "mark-mixed" => Road("<rect x='42' y='4' width='5' height='92' fill='#fff'/><g fill='#fff'><rect x='53' y='6' width='5' height='18'/><rect x='53' y='40' width='5' height='18'/><rect x='53' y='74' width='5' height='18'/></g>"),
        "mark-stop-line" => Road("<rect x='10' y='56' width='80' height='10' fill='#fff'/>" + Text("STOP", 20, "#fff", 34)),
        "mark-yield-line" => Road("<g fill='#fff'><rect x='8' y='58' width='16' height='8'/><rect x='30' y='58' width='16' height='8'/><rect x='52' y='58' width='16' height='8'/><rect x='74' y='58' width='16' height='8'/></g><polygon points='34,18 66,18 50,46' fill='none' stroke='#fff' stroke-width='5'/>"),
        "mark-zebra" => Road("<g fill='#fff'><rect x='10' y='16' width='10' height='68'/><rect x='28' y='16' width='10' height='68'/><rect x='46' y='16' width='10' height='68'/><rect x='64' y='16' width='10' height='68'/><rect x='82' y='16' width='8' height='68'/></g>"),
        "mark-lane-arrows" => Road("<rect x='48' y='4' width='4' height='92' fill='#fff' stroke-dasharray='10 8'/><g fill='#fff'><path d='M26 88 V44 H18 L28 26 L38 44 H30 V88 Z'/><path d='M70 88 V56 Q70 44 80 44 H82 V36 L94 50 L82 64 V54 H80 Q76 54 76 58 V88 Z' transform='translate(-12,0)'/></g>"),
        "mark-hatched" => Road("<path d='M50 8 L70 92 H30 Z' fill='none' stroke='#fff' stroke-width='4'/><g stroke='#fff' stroke-width='5'><line x1='46' y1='30' x2='56' y2='22'/><line x1='42' y1='48' x2='60' y2='34'/><line x1='38' y1='66' x2='64' y2='46'/><line x1='34' y1='84' x2='68' y2='58'/></g>"),
        "mark-kerb-red-white" => Road($"<rect x='62' y='4' width='34' height='92' fill='#b8b3a8'/><g fill='{Red}'><rect x='58' y='4' width='8' height='16'/><rect x='58' y='36' width='8' height='16'/><rect x='58' y='68' width='8' height='16'/></g><g fill='#fff'><rect x='58' y='20' width='8' height='16'/><rect x='58' y='52' width='8' height='16'/><rect x='58' y='84' width='8' height='12'/></g>"),
        "mark-edge" => Road("<rect x='72' y='4' width='5' height='92' fill='#fff'/><rect x='77' y='4' width='19' height='92' fill='#9c8b6e'/><g fill='#fff'><rect x='30' y='8' width='4' height='16'/><rect x='30' y='42' width='4' height='16'/><rect x='30' y='76' width='4' height='16'/></g>"),

        // ---- temporary (yellow)
        "temp-works" => Yellow3(Person(46, 64, 0.9) + "<line x1='56' y1='58' x2='68' y2='80' stroke='#111' stroke-width='4'/><path d='M30 82 Q40 72 50 82 Z' fill='#111'/>"),
        "temp-narrow" => Yellow3("<g stroke='#111' stroke-width='6' fill='none'><path d='M36 82 V70 L42 58 V40'/><path d='M64 82 V70 L58 58 V40'/></g>"),
        "temp-gravel" => Yellow3(CarSide(42, 70, 0.6) + "<g fill='#111'><circle cx='62' cy='60' r='3'/><circle cx='70' cy='52' r='2.5'/><circle cx='68' cy='68' r='3'/><circle cx='76' cy='62' r='2'/><circle cx='58' cy='48' r='2'/></g>"),
        "temp-detour" => $"<rect x='4' y='22' width='92' height='56' rx='5' fill='{Yellow}' stroke='#111' stroke-width='3'/>" + Text("DÉVIATION", 13, "#111", 38) + "<path d='M22 62 H66 V54 L82 64 L66 74 V66 H22 Z' fill='#111'/>",
        "temp-flag" => $"<rect x='46' y='54' width='8' height='42' fill='#111'/><circle cx='50' cy='30' r='26' fill='{Red}' stroke='#fff' stroke-width='3'/><circle cx='50' cy='30' r='14' fill='none' stroke='#fff' stroke-width='3'/>",
        "temp-barrier" => $"<rect x='6' y='36' width='88' height='26' fill='#fff' stroke='#111' stroke-width='2'/><g fill='{Red}'><path d='M6 36 H20 L6 50 Z'/><path d='M30 36 H44 L24 62 H10 Z'/><path d='M54 36 H68 L48 62 H34 Z'/><path d='M78 36 H92 L72 62 H58 Z'/><path d='M94 50 V62 H82 Z'/></g><g fill='#111'><rect x='14' y='62' width='5' height='30'/><rect x='81' y='62' width='5' height='30'/></g>",
        _ => null
    };
}
