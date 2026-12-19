namespace ElDriving.Sim;

/// <summary>How one situation of the trip went.</summary>
/// <param name="Tries">Answers picked before the right one (0: right at the first try).</param>
public sealed record TripResult(Situation Situation, int Tries, IReadOnlyList<int> Wrong);

/// <summary>
/// The trip as it is driven: the situation ahead staged and waiting, the cruise that leads to it, the answers, the
/// rewinds and the results. The page draws it and asks the questions; the tests drive it without a renderer.
/// </summary>
public sealed class TripJourney
{
    /// <summary>The cruise gives up after this long and the trip moves on to the situation (shown as a jump ahead), s.</summary>
    public const double CruiseCap = 130;

    public IReadOnlyList<(TripLeg Leg, Situation Situation)> Stops { get; }
    public int Index { get; private set; }
    public (TripLeg Leg, Situation Situation) Stop => Stops[Index];
    /// <summary>The situation ahead, staged: still and waiting while the cruise drives to it.</summary>
    public Simulation Scene { get; private set; } = null!;
    /// <summary>The drive to the situation ahead (null once there).</summary>
    public Simulation? Cruise { get; private set; }
    public Simulation Active => Cruise ?? Scene;
    public double CruiseTime { get; private set; }
    /// <summary>Wrong answers already picked in this situation.</summary>
    public List<int> Wrong { get; } = new();
    public List<TripResult> Results { get; } = new();
    public bool Done => Index >= Stops.Count;
    /// <summary>Situations that could not be staged anywhere, skipped.</summary>
    public List<Situation> Skipped { get; } = new();

    /// <summary>The car is suddenly somewhere else: glide (true) when it is about the same place, cut otherwise.</summary>
    public event Action<bool>? Moved;
    /// <summary>The cruise did not get there in time (or got stuck): the trip jumps ahead to the situation.</summary>
    public event Action? JumpedAhead;

    private readonly Random _rng;
    private readonly int _seed;
    private City? _city;
    private DriveConfig? _sceneConfig;
    private int _nextId = 1;
    private Vec2 _stuckAt;
    private double _stuckTime;

    /// <param name="from">The first situation (to carry on a trip left half-way).</param>
    public TripJourney(int seed, int from = 0, IEnumerable<string>? skip = null)
    {
        _seed = seed;
        _rng = new Random(seed);
        var done = skip?.ToHashSet() ?? new HashSet<string>();
        Stops = Trip.Stops().Where(s => !done.Contains(s.Situation.Id)).ToList();
        Index = Math.Clamp(from, 0, Stops.Count);
    }

    /// <summary>Stages the first situation and goes straight into it (the trip begins parked at the kerb).</summary>
    public bool Begin()
    {
        while (!Done)
        {
            var (leg, _) = Stop;
            var heart = City.NodePos(leg.Way[0].I, leg.Way[0].J);
            if (Stage(leg.Town ? heart : Trip.NearFor(leg, LegIndex(), heart, _rng)))
            {
                Cruise = null;
                Moved?.Invoke(false);
                return true;
            }
            Skipped.Add(Stop.Situation);
            Index++;
        }
        return false;
    }

    /// <summary>One frame: the cruise or the situation moves on.</summary>
    public void Tick(double dt)
    {
        if (Done) return;
        if (Cruise is not { } c)
        {
            Scene.Tick(dt, InputKeys.None);
            return;
        }
        try { c.Tick(dt, InputKeys.None); }
        catch (InvalidOperationException ex)
        {
            // The cruise is only the way there: whatever goes wrong on it, the trip goes on to the situation.
            Console.Error.WriteLine(ex.Message);
            Arrive(jump: true);
            return;
        }
        CruiseTime += dt;
        if (Vec2.Dist(c.Player.Pos, _stuckAt) > 4) { _stuckAt = c.Player.Pos; _stuckTime = 0; }
        else _stuckTime += dt;
        if (c.CruiseArrived) Arrive(jump: false);
        else if (CruiseTime > CruiseCap || _stuckTime > 35) Arrive(jump: true);
    }

    /// <summary>Straight to the situation ahead (the page's "skip ahead").</summary>
    public void SkipCruise()
    {
        if (Cruise != null) Arrive(jump: true);
    }

    private void Arrive(bool jump)
    {
        Cruise = null;
        if (jump) JumpedAhead?.Invoke();
        Moved?.Invoke(!jump);
    }

    // ------------------------------------------------------------------ the situation

    public void Answer(int k)
    {
        if (Cruise != null || Scene.GuidedPhase != GuidedPhase.Decision || Wrong.Contains(k)) return;
        Scene.AnswerSituation(k);
        if (k != 0) Wrong.Add(k);
    }

    /// <summary>After a wrong answer: the situation again, from the moment of the question.</summary>
    public void Rewind()
    {
        if (Cruise != null || _sceneConfig is null) return;
        var config = Copy(_sceneConfig);
        Scene = new Simulation(config, _city, Scene.NextId + 1000);
        Scene.SkipToDecision();
        Moved?.Invoke(false);
    }

    /// <summary>The situation was handled right: on to the next one, cruising there.</summary>
    public void Next()
    {
        if (Cruise != null || Done) return;
        Results.Add(new TripResult(Stop.Situation, Wrong.Count, Wrong.ToList()));
        Wrong.Clear();
        var last = Scene;
        Index++;
        while (!Done)
        {
            var (leg, sit) = Stop;
            if (Stage(Trip.NearFor(leg, LegIndex(), last.Player.Pos, _rng)))
            {
                StartCruise(last, leg, sit);
                return;
            }
            Skipped.Add(sit);
            Index++;
        }
    }

    /// <summary>The position of the current situation in its leg.</summary>
    private int LegIndex() => Array.IndexOf(Stop.Leg.Situations, Stop.Situation.Id);

    /// <summary>Puts the current situation in the world near <paramref name="near"/>, ready and waiting.</summary>
    private bool Stage(Vec2 near)
    {
        var sit = Stop.Situation;
        int firstId = _nextId + 200_000;
        for (int attempt = 0; attempt < 4; attempt++)
        {
            var config = new DriveConfig
            {
                Seed = _city is null ? _seed : _rng.Next(1, 99999), Situation = sit.Id, Trip = true,
                Near = attempt < 3 ? near : null
            };
            try
            {
                Scene = new Simulation(Copy(config), _city, firstId);
                _city ??= Scene.City;
                _sceneConfig = config;
                _nextId = Scene.NextId + 1000;
                return true;
            }
            catch (InvalidOperationException ex)
            {
                Console.Error.WriteLine(ex.Message);
            }
        }
        return false;
    }

    private void StartCruise(Simulation from, TripLeg leg, Situation sit)
    {
        var p = from.Player;
        int via = Trip.ViaFor(_city!, leg, p.Pos, Scene.Player.Pos, _rng);
        var config = new DriveConfig
        {
            Seed = _rng.Next(1, 99999), TimeOfDay = sit.TimeOfDay, Weather = sit.Weather, Day = 2, Season = 2, Traffic = 0,
            LiveFeedback = false, Cruise = Scene.CruiseTo(p.Pos, p.Angle, Math.Max(0, p.Speed), via)
        };
        CruiseTime = 0;
        _stuckTime = 0;
        _stuckAt = p.Pos;
        try
        {
            Cruise = new Simulation(config, _city, _nextId);
            _nextId = Math.Max(_nextId, Cruise.NextId) + 50_000;
            Cruise.Player.Lights = from.Player.Lights || sit.Weather != 0 || sit.TimeOfDay == 4;
            Moved?.Invoke(true);
        }
        catch (Exception ex) when (ex is InvalidOperationException or ArgumentException or IndexOutOfRangeException)
        {
            // No road to drive from here: straight to the situation.
            Console.Error.WriteLine(ex.Message);
            Cruise = null;
            JumpedAhead?.Invoke();
            Moved?.Invoke(false);
        }
    }

    /// <summary>The simulation changes the configuration it is given (a situation sets its own options): stage from a copy.</summary>
    private static DriveConfig Copy(DriveConfig c) => new()
    {
        Seed = c.Seed, Situation = c.Situation, Trip = c.Trip, Near = c.Near
    };
}
