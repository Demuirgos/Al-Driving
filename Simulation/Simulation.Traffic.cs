namespace ElDriving.Sim;

/// <summary>
/// How busy each part of the world is, hour by hour: the centre packs up at the rush hours and stays lively in the
/// evening; the souk is all people from late morning and again after the afternoon heat; residential quarters empty in
/// the morning and fill again at night; the industrial zone works early and is dead on Sunday. Friday has its midday
/// prayer lull, Saturday no commute, Sunday a slow morning. Schools fill their streets at opening and closing times and
/// towns have their weekly souk. Traffic is generated where and when it is busy, so the city decides how busy it is.
/// </summary>
public sealed partial class Simulation
{
    // Hourly activity, 0 h … 23 h, on a working day. 1 = an ordinary busy street.
    private static readonly double[] VehCentre = { .3, .22, .18, .16, .18, .3, .55, 1.1, 1.5, 1.3, 1.1, 1.15, 1.3, 1.25, 1.1, 1.05, 1.15, 1.45, 1.6, 1.45, 1.15, .85, .6, .42 };
    private static readonly double[] VehSouk = { .15, .1, .08, .08, .1, .2, .35, .55, .75, .95, 1.1, 1.15, 1.1, .9, .8, .85, 1.1, 1.25, 1.3, 1.2, .95, .7, .45, .25 };
    private static readonly double[] VehHome = { .16, .12, .1, .1, .12, .22, .45, .95, 1.1, .7, .5, .5, .62, .62, .55, .55, .62, .85, 1.0, .9, .72, .52, .36, .24 };
    private static readonly double[] VehIndustry = { .12, .1, .1, .12, .2, .45, .95, 1.25, 1.1, .85, .8, .8, .75, .8, .82, .85, .95, 1.1, .6, .32, .2, .15, .12, .12 };
    private static readonly double[] VehMotorway = { .3, .22, .2, .2, .25, .4, .75, 1.15, 1.2, .95, .85, .85, .9, .9, .85, .9, 1.05, 1.25, 1.3, 1.05, .8, .6, .45, .36 };
    private static readonly double[] VehCountry = { .2, .14, .12, .12, .16, .3, .55, .85, .9, .8, .75, .75, .8, .75, .7, .72, .8, .95, 1.0, .85, .62, .45, .32, .25 };

    private static readonly double[] PedCentre = { .15, .1, .06, .05, .05, .1, .3, .7, 1.1, 1.0, 1.0, 1.1, 1.3, 1.25, 1.0, 1.0, 1.1, 1.35, 1.45, 1.45, 1.25, 1.0, .6, .35 };
    private static readonly double[] PedSouk = { .06, .04, .03, .03, .03, .06, .2, .45, .75, 1.2, 1.6, 1.75, 1.7, 1.3, 1.0, 1.1, 1.5, 1.8, 1.85, 1.8, 1.5, 1.15, .6, .25 };
    private static readonly double[] PedHome = { .05, .03, .02, .02, .03, .08, .3, .65, 1.0, .55, .45, .5, .85, .7, .65, .6, .7, .9, 1.0, 1.05, .9, .6, .3, .12 };
    private static readonly double[] PedIndustry = { .05, .04, .04, .05, .1, .25, .55, .6, .45, .3, .3, .3, .45, .35, .3, .3, .35, .5, .25, .1, .05, .05, .05, .05 };

    private static double At(double[] curve, double h)
    {
        int a = (int)Math.Floor(h) % 24, b = (a + 1) % 24;
        double t = h - Math.Floor(h);
        return curve[a] + (curve[b] - curve[a]) * t;
    }

    /// <summary>The day changes the curve: Friday prayer, the weekend.</summary>
    private double DayFactor(District d, bool peds, double h)
    {
        double f = 1;
        if (Friday && h >= 12.3 && h <= 14.2)
            // Midday prayer: the centre and the souk empty, then fill again just after.
            f *= d is District.Centre or District.Souk or District.Residential ? 0.55 : 0.8;
        if (Friday && h > 14.2 && h < 15.5 && d is District.Souk or District.Centre) f *= peds ? 1.35 : 1.15;
        if (Saturday)
        {
            if (Bell(h, 8, 1.2) > 0.3) f *= 0.65;                            // no school, many off work
            if (d is District.Souk or District.Centre) f *= peds ? 1.25 : 1.1; // shopping
            if (d == District.Industrial) f *= 0.55;
        }
        if (Sunday)
        {
            f *= h < 11 ? 0.4 : 0.85;                                         // a late, slow morning
            if (d == District.Industrial) f *= 0.25;
            if (d == District.Outside && h > 15 && h < 20) f *= 1.25;         // families back from the coast
            if (d == District.Souk) f *= 0.9;
        }
        return f;
    }

    /// <summary>Activity (vehicles or people) of a place now.</summary>
    private double ActivityAt(Vec2 pos, Zone zone, bool peds, Edge? edge = null)
    {
        int i = (int)Math.Round(pos.X / City.Block), j = (int)Math.Round(pos.Y / City.Block);
        var d = zone == Zone.City ? City.DistrictAt(i, j) : District.Outside;
        double h = Hour;
        double a;
        if (d == District.Outside)
        {
            if (peds) return zone == Zone.City ? 0.3 * At(PedHome, h) : 0;
            a = zone == Zone.Motorway ? At(VehMotorway, h) : At(VehCountry, h) * (zone == Zone.Mountain ? 0.6 : 0.85);
        }
        else
        {
            a = d switch
            {
                District.Centre => At(peds ? PedCentre : VehCentre, h),
                District.Souk => At(peds ? PedSouk : VehSouk, h),
                District.Industrial => At(peds ? PedIndustry : VehIndustry, h),
                District.Outskirts => At(peds ? PedHome : VehHome, h) * 0.7,
                _ => At(peds ? PedHome : VehHome, h)
            };
            var size = City.SettlementKindNear(i, j);
            a *= size switch { Settlement.Big => 1.15, Settlement.Medium => 1.0, Settlement.Town => 0.8, _ => 0.6 };
            // The weekly souk: towns and villages come alive (Sunday has none).
            if (size is Settlement.Town or Settlement.Village && City.MarketDay(i, j) == Weekday && h > 7 && h < 15
                && d is District.Centre or District.Souk)
                a *= peds ? 2.0 : 1.6;
        }
        a *= DayFactor(d, peds, h) * Flow(i, j, peds);
        if (edge != null)
        {
            // Schools: the gate at opening and closing times.
            if (edge.School && !Weekend)
            {
                double s = Math.Max(Math.Max(Bell(h, 8.1, 0.3), Bell(h, 12.1, 0.3)), Math.Max(Bell(h, 14.1, 0.3), Bell(h, 16.6, 0.35)));
                a *= 1 + s * (peds ? 2.2 : 1.0);
            }
            // Main roads carry more than back streets.
            if (!peds && (edge.Lanes >= 2 || edge.Zone == Zone.Motorway)) a *= 1.5;
        }
        // Rain and sand keep people indoors and put more of them in cars.
        if (peds) a *= Math.Max(0.25, 1 - 0.6 * Precip - 0.5 * Dust);
        else a *= 1 + 0.1 * Precip;
        // The night-time traffic is lighter still when it is dark (people go home early in winter).
        if (Darkness > 0.6 && Hour > 18 && Hour < 22) a *= Season == Season.Winter ? 0.85 : 1;
        return a;
    }

    /// <summary>
    /// Traffic comes in waves: on top of the hour and the place, each neighbourhood fills up and empties again over a minute
    /// or two, so one street is jammed while the next is nearly empty, and neither stays that way.
    /// </summary>
    private double Flow(int i, int j, bool peds)
    {
        if (Drill != null || Situation != null) return 1;
        double p = Config.Seed % 97, t = Time;
        double w = 0.55 * Math.Sin(i * 0.55 + t / 23 + p) * Math.Sin(j * 0.5 - t / 31 + p * 1.7) + 0.4 * Math.Sin(t / 41 + (i + j) * 0.16 + p * 0.6);
        return Math.Exp(peds ? w * 0.6 : w * 1.15);   // vehicles: about a third to three times the usual
    }

    private double ActivityOf(Edge e, bool peds) => ActivityAt((City.Nodes[e.A].Pos + City.Nodes[e.B].Pos) * 0.5, e.Zone, peds, e);

    private double _actAt = -99, _vehActivity = 1, _pedActivity = 1;
    private District _districtHere = District.Outside;

    /// <summary>Average activity of the streets around the player (refreshed every two seconds).</summary>
    private (double veh, double ped) ActivityAround
    {
        get
        {
            if (Time - _actAt > 2 || _actAt < 0)
            {
                _actAt = Time;
                var near = NearEdges();
                double sv = 0, sp = 0; int n = 0;
                foreach (var e in near) { sv += ActivityOf(e, false); sp += ActivityOf(e, true); n++; }
                if (n > 0) { _vehActivity = sv / n; _pedActivity = sp / n; }
                else { _vehActivity = ActivityAt(Player.Pos, CurrentZone, false); _pedActivity = ActivityAt(Player.Pos, CurrentZone, true); }
                int i = (int)Math.Round(Player.Pos.X / City.Block), j = (int)Math.Round(Player.Pos.Y / City.Block);
                _districtHere = CurrentZone == Zone.City ? City.DistrictAt(i, j) : District.Outside;
            }
            return (_vehActivity, _pedActivity);
        }
    }

    /// <summary>Your choice on top of what the city does: quieter, as it is, or busier.</summary>
    private double TrafficChoice => Config.Traffic switch { 0 => 0.55, 2 => 1.45, _ => 1.0 };

    /// <summary>Ambient vehicles wanted around the player now (capped to keep the simulation fast).</summary>
    public int VehicleTarget => Situation != null ? 0 : (int)Math.Min(City.Course?.MaxVehicles ?? 54, Math.Round(30 * TrafficChoice * ActivityAround.veh * Capacity));

    /// <summary>Fewer cars where frames take long (a phone, an old laptop), down to 60 %.</summary>
    private double Capacity => Drill != null ? 1 : MathUtil.Clamp(0.045 / _frameTime, 0.6, 1);
    public int WalkerTargetNow => (int)Math.Min(City.Course?.MaxWalkers ?? 72, Math.Round(34 * TrafficChoice * ActivityAround.ped));

    /// <summary>Should a vehicle (or walker) be put on this edge? Busy streets get more of them.</summary>
    private bool AcceptSpawnOn(Edge e, bool peds)
    {
        double a = ActivityOf(e, peds);
        return _rng.NextDouble() < Math.Clamp(0.05 + a * a / 2.2, 0.05, 1);
    }

    /// <summary>The district the player is in (for the HUD).</summary>
    public District DistrictHere { get { _ = ActivityAround; return _districtHere; } }

    /// <summary>How busy it is around the player: 0 quiet, 1 light, 2 normal, 3 busy, 4 congested.</summary>
    public int TrafficLevel
    {
        get
        {
            double a = ActivityAround.veh * TrafficChoice;
            return a < 0.35 ? 0 : a < 0.65 ? 1 : a < 1.05 ? 2 : a < 1.4 ? 3 : 4;
        }
    }

    public static readonly string[] TrafficLevelNames = { "quiet roads", "light traffic", "normal traffic", "busy", "heavy traffic" };

    /// <summary>Why it is as busy as it is (for the HUD): the time and the place.</summary>
    public string TrafficReason
    {
        get
        {
            double h = Hour;
            var d = DistrictHere;
            int i = (int)Math.Round(Player.Pos.X / City.Block), j = (int)Math.Round(Player.Pos.Y / City.Block);
            var size = City.SettlementKindNear(i, j);
            if (d is District.Centre or District.Souk && size is Settlement.Town or Settlement.Village && City.MarketDay(i, j) == Weekday && h > 7 && h < 15)
                return "weekly souk";
            if (Friday && h >= 12.3 && h <= 14.2) return "Friday prayer";
            if (Rush) return h < 12 ? "morning rush hour" : "evening rush hour";
            if (h >= 23 || h < 5.5) return "night";
            if (Sunday && h < 11) return "Sunday morning";
            return d switch
            {
                District.Centre => "city centre",
                District.Souk => "souk",
                District.Industrial => Weekend ? "industrial zone, closed" : "industrial zone",
                District.Residential => "residential quarter",
                District.Outskirts => "outskirts",
                _ => CurrentZone switch { Zone.Motorway => "motorway", Zone.Mountain => "mountain road", Zone.Rural => "country road", _ => "" }
            };
        }
    }

    public static string DistrictName(District d) => d switch
    {
        District.Centre => "centre", District.Souk => "souk", District.Residential => "residential",
        District.Industrial => "industrial zone", District.Outskirts => "outskirts", _ => ""
    };
}
