package frc.robot;

import edu.wpi.first.math.MathUtil;
import edu.wpi.first.math.geometry.Rotation2d;
import edu.wpi.first.math.geometry.Translation2d;
import edu.wpi.first.math.kinematics.ChassisSpeeds;
import edu.wpi.first.math.kinematics.SwerveDriveKinematics;
import edu.wpi.first.math.kinematics.SwerveModuleState;
import edu.wpi.first.networktables.DoubleArrayPublisher;
import edu.wpi.first.networktables.DoubleArraySubscriber;
import edu.wpi.first.networktables.NetworkTableInstance;
import edu.wpi.first.networktables.StringArrayPublisher;
import edu.wpi.first.wpilibj.DriverStation;
import edu.wpi.first.wpilibj.GenericHID.RumbleType;
import edu.wpi.first.wpilibj.PowerDistribution;
import edu.wpi.first.wpilibj.RobotController;
import edu.wpi.first.wpilibj.TimedRobot;
import edu.wpi.first.wpilibj.Timer;
import edu.wpi.first.wpilibj.XboxController;
import edu.wpi.first.wpilibj.smartdashboard.SendableChooser;
import edu.wpi.first.wpilibj.smartdashboard.SmartDashboard;
import frc.robot.Constants.ModuleConstants;
import frc.robot.Constants.OI;
import frc.robot.Constants.TestLimits;
import java.util.List;

/**
 * Bench test for MAXSwerve modules (the ones listed in {@link Constants#kModules}).
 * MODULES ON BLOCKS, WHEELS OFF THE GROUND.
 *
 * <p>Pick a mode from "Test Mode" on the dashboard, then enable TELEOP in the Driver Station.
 * Every enable restarts the selected test from the beginning. Results print to the Driver
 * Station console and are shown under "Result/..." on the dashboard.
 *
 * <ul>
 *   <li><b>Readout</b>: never moves anything. Turn the wheels by hand and watch the angles.
 *   <li><b>Self test</b>: steering direction check, steer to 0/90/180/270/0, then drive slowly
 *       forward and back at 0 deg. All modules run at once; each passes or fails on its own and a
 *       failed module stops.
 *   <li><b>Joystick</b>: hold RIGHT BUMPER (deadman). Left stick drives any direction, right stick left/right
 *       turns (both at once works). A/B/X/Y point all wheels at 0/90/180/270 deg without driving.
 *   <li><b>Phone app</b>: the same, driven from the test page in tests/hardware/app-drive-test through its laptop
 *       link (drag = drive, Turn left/right = turn, direction buttons = point). The page only sends while a finger
 *       is on it; if commands stop arriving for {@link TestLimits#kAppTimeoutSec}, everything stops.
 *   Driving without turning moves every wheel the same way (works with loose modules). Turning is real swerve:
 *   each wheel gets its own angle and speed from WPILib's SwerveDriveKinematics and the module positions in
 *   {@link Constants#kModules}, so it only turns once those are measured (kCartPositionsMeasured). Robot-relative
 *   (no gyro yet): "forward" is the frame's front. (These were four modes; Cart joystick/phone are now built in.)
 * </ul>
 */
public class Robot extends TimedRobot {
  private enum Mode { READOUT, SELF_TEST, JOYSTICK, APP }

  private final List<TestModule> modules = Constants.kModules.stream()
      .map(id -> new TestModule(id))
      .toList();
  private final List<SelfTest> selfTests = modules.stream().map(SelfTest::new).toList();

  private final XboxController controller = new XboxController(OI.kControllerPort);
  /** [seq, x, y, pointDeg] from the app link; x forward, y left, -1..1; pointDeg < 0 = none. */
  private final DoubleArraySubscriber appCommand = NetworkTableInstance.getDefault()
      .getDoubleArrayTopic("/AppDrive/cmd").subscribe(new double[0]);
  private double appLastSeq = Double.NaN;
  /** [volts, total amps] of the real battery, for the laptop mirror to pass on to the Pi's app (2026-12-10). */
  private final DoubleArrayPublisher batteryOut = NetworkTableInstance.getDefault()
      .getDoubleArrayTopic("/MaxDesk/battery").publish();
  private PowerDistribution pdh;   // the REV PDH (CAN ID 1); null if it can't be opened: volts only then
  private double lastBatteryPub = 0;
  private boolean pdhTried = false;
  /** Each module's appStatus() back to back, and their names, for the phone app's Wheels panel (via the mirror). */
  private final DoubleArrayPublisher wheelsOut = NetworkTableInstance.getDefault()
      .getDoubleArrayTopic("/MaxDesk/wheels").publish();
  /** [session, count] from the phone app's Reset button (via the mirror): a new count in the same session clears the jam cut-offs. */
  private final DoubleArraySubscriber resetJamIn = NetworkTableInstance.getDefault()
      .getDoubleArrayTopic("/MaxDesk/resetJam").subscribe(new double[0]);
  private double lastResetSession = Double.NaN, lastResetCount = Double.NaN;
  private final StringArrayPublisher wheelNamesOut = NetworkTableInstance.getDefault()
      .getStringArrayTopic("/MaxDesk/wheelNames").publish();
  private double appFreshSince = Double.NEGATIVE_INFINITY;
  /** Null if the module positions can't make a swerve (fewer than 2 modules): the Cart modes refuse. */
  private final SwerveDriveKinematics kinematics = makeKinematics();
  private final double cartMaxSpeedMps =
      TestLimits.kMaxDrivePercent * ModuleConstants.kDriveWheelFreeSpeedMps;
  private final double cartMaxOmega = cartMaxSpeedMps / Math.max(0.05, Constants.kModules.stream()
      .mapToDouble(id -> Math.hypot(id.xMeters(), id.yMeters())).max().orElse(0.05));
  private final SendableChooser<Mode> modeChooser = new SendableChooser<>();
  private Mode mode = Mode.READOUT;
  // The Xbox controller picks the mode too, so no dashboard is needed: Start = next, Back = previous, only while
  // DISABLED (a mode never changes mid-drive). A change made on the dashboard's "Test Mode" chooser wins.
  private Mode picked = null;
  private Mode lastChooser = null;
  private double rumbleUntil = 0;
  private Rotation2d joystickAngle = Rotation2d.kZero;

  public Robot() {
    modeChooser.setDefaultOption("Readout (no motion)", Mode.READOUT);
    modeChooser.addOption("Self test (scripted)", Mode.SELF_TEST);
    modeChooser.addOption("Joystick (hold RB, right stick turns)", Mode.JOYSTICK);
    modeChooser.addOption("Phone app (drive + turn)", Mode.APP);
    SmartDashboard.putData("Test Mode", modeChooser);
    for (TestModule m : modules) {
      if (!m.configOk()) {
        System.err.println("Module " + m.name() + " did not configure. Fix CAN before enabling.");
      }
    }
  }

  @Override
  public void robotPeriodic() {
    publishBattery();
    resetJamFromApp();
    for (TestModule m : modules) m.publish();
    pickModeFromController();
    SmartDashboard.putString("Running Mode", isEnabled() ? mode.toString() : "DISABLED");
    SmartDashboard.putString("Next Mode", label(selectedMode()));
  }

  private static String label(Mode m) {
    return switch (m) {
      case READOUT -> "Readout (no motion)";
      case SELF_TEST -> "Self test (scripted)";
      case JOYSTICK -> "Joystick (hold RB, right stick turns)";
      case APP -> "Phone app (drive + turn)";
    };
  }

  /** The mode the next enable will run: the controller's pick, unless the dashboard chooser changed since. */
  private Mode selectedMode() {
    Mode ch = modeChooser.getSelected();
    if (ch != lastChooser) {
      if (lastChooser != null) picked = null;   // someone used the dashboard: it wins
      lastChooser = ch;
    }
    return picked != null ? picked : (ch != null ? ch : Mode.READOUT);
  }

  private void pickModeFromController() {
    boolean next = controller.getStartButtonPressed(), prev = controller.getBackButtonPressed();
    double now = Timer.getFPGATimestamp();
    if (rumbleUntil > 0 && now > rumbleUntil) { controller.setRumble(RumbleType.kBothRumble, 0); rumbleUntil = 0; }
    if (!next && !prev) return;
    if (isEnabled()) {
      DriverStation.reportWarning("Disable first to change the mode (now running: " + label(mode) + ")", false);
      return;
    }
    Mode[] all = Mode.values();
    int i = selectedMode().ordinal();
    picked = all[(i + (next ? 1 : all.length - 1)) % all.length];
    DriverStation.reportWarning("Mode " + (picked.ordinal() + 1) + "/" + all.length + ": " + label(picked)
        + ". Enable TeleOperated to run it. (Start = next, Back = previous)", false);
    controller.setRumble(RumbleType.kBothRumble, 0.6);
    rumbleUntil = now + 0.25;
  }

  @Override
  public void disabledInit() {
    stopAll();
  }

  private double lastConfigRetry = 0;

  /**
   * The phone app's Reset (2026-12-10): the owner fixed the jam and pressed Reset on the wheel. Same as disable then
   * enable for the jam cut-offs only: every module drives again (brake back on), the wheels straighten first.
   * The first value of a mirror session is only remembered, never acted on.
   */
  private void resetJamFromApp() {
    double[] r = resetJamIn.get();
    if (r.length < 2) return;
    boolean sameSession = r[0] == lastResetSession;
    boolean newPress = sameSession && r[1] != lastResetCount;
    lastResetSession = r[0];
    lastResetCount = r[1];
    if (!newPress) return;   // first value of a session (mirror or roboRIO just started): only remembered
    boolean any = false;
    for (TestModule m : modules) {
      if (m.stalled() || m.turnStalled()) { any = true; m.clearStall(); }
    }
    String msg = any ? "Jam reset from the phone app: all modules drive again." : "Jam reset from the phone app: nothing was jammed.";
    System.out.println(msg);
    DriverStation.reportWarning(msg, false);
    if (any && isEnabled() && (mode == Mode.JOYSTICK || mode == Mode.APP)) straightenStart = Timer.getFPGATimestamp();
  }

  /** Battery volts (roboRIO's own reading) and the PDH's total current, 4 times a second. */
  private void publishBattery() {
    double now = Timer.getFPGATimestamp();
    if (now - lastBatteryPub < 0.25) return;
    lastBatteryPub = now;
    if (pdh == null && !pdhTried) {
      pdhTried = true;
      try { pdh = new PowerDistribution(1, PowerDistribution.ModuleType.kRev); } catch (RuntimeException e) { pdh = null; }
    }
    // Volts from the PDH when it answers (2026-12-11: it reads within ~0.1 V of the battery; the roboRIO's own reading
    // was ~0.4 V low through its wiring), else the roboRIO's. Third number: 1 = PDH, 0 = roboRIO.
    double amps = Double.NaN, pdhVolts = Double.NaN;
    if (pdh != null) {
      try { amps = pdh.getTotalCurrent(); pdhVolts = pdh.getVoltage(); } catch (RuntimeException e) { amps = Double.NaN; pdhVolts = Double.NaN; }
    }
    boolean usePdh = Double.isFinite(pdhVolts) && pdhVolts > 5;
    batteryOut.set(new double[] {usePdh ? pdhVolts : RobotController.getBatteryVoltage(), amps, usePdh ? 1 : 0});
    double[] all = new double[modules.size() * 8];
    String[] names = new String[modules.size()];
    for (int i = 0; i < modules.size(); i++) {
      System.arraycopy(modules.get(i).appStatus(), 0, all, i * 8, 8);
      names[i] = modules.get(i).name();
    }
    wheelsOut.set(all);
    wheelNamesOut.set(names);
  }

  // Straighten on enable (owner's request 2026-12-10): in Joystick and Phone app mode, every wheel first turns to
  // straight ahead (0 deg) with the drive off, and is checked, before any driving.
  private static final double kStraightTolDeg = 3.0, kStraightMaxSec = 2.0;
  private double straightenStart = Double.NaN;   // NaN = not straightening

  /** One step of straightening. Returns true while still at it (no driving yet). */
  private boolean straighten() {
    if (Double.isNaN(straightenStart)) return false;
    double now = Timer.getFPGATimestamp();
    boolean allThere = true;
    for (TestModule m : modules) {
      if (!m.configOk() || m.turnStalled()) continue;
      m.drivePercent(0);
      m.steerTo(0);
      if (Math.abs(m.angleErrorDeg(0)) > kStraightTolDeg) allThere = false;
    }
    boolean timedOut = now - straightenStart > kStraightMaxSec;
    if (!allThere && !timedOut) return true;
    StringBuilder off = new StringBuilder();
    for (TestModule m : modules) {
      double err = m.angleErrorDeg(0);
      if (!m.configOk() || m.turnStalled() || Math.abs(err) > kStraightTolDeg) {
        off.append(String.format(" %s at %.0f deg%s;", m.name(), -err,
            !m.configOk() ? " (not answering)" : m.turnStalled() ? " (steering jammed)" : ""));
      }
    }
    String msg = off.length() == 0
        ? String.format("Wheels straight: all %d within %.0f deg of straight ahead.", modules.size(), kStraightTolDeg)
        : "Wheels NOT all straight after " + kStraightMaxSec + " s:" + off
          + " Check that module turns freely by hand, then disable and enable again. Driving anyway.";
    if (off.length() == 0) System.out.println(msg); else System.err.println(msg);
    DriverStation.reportWarning(msg, false);
    SmartDashboard.putBoolean("Wheels straight", off.length() == 0);
    straightenStart = Double.NaN;
    return false;
  }

  /** While disabled, keep retrying (and saving) the settings of any module that missed them, once a second. */
  @Override
  public void disabledPeriodic() {
    double now = Timer.getFPGATimestamp();
    if (now - lastConfigRetry < 1.0) return;
    lastConfigRetry = now;
    for (TestModule m : modules) {
      if (!m.configOk() && m.retryConfigIfNeeded(false)) {
        String msg = "Module " + m.name() + ": settings sent and saved on retry.";
        System.out.println(msg);
        DriverStation.reportWarning(msg, false);
      }
    }
  }

  @Override
  public void teleopInit() {
    mode = selectedMode();
    stopAll();
    for (TestModule m : modules) {
      m.clearStall();
      if (!m.configOk()) {
        boolean ok = m.retryConfigIfNeeded(true);
        String msg = ok ? "Module " + m.name() + ": settings sent on retry, it will run now."
            : "Module " + m.name() + " still not answering on CAN: it stays STOPPED. Check the CAN wires and the"
              + " power leads of its two SPARKs, and their IDs (REV Hardware Client).";
        System.err.println(msg);
        DriverStation.reportWarning(msg, false);
      }
    }
    System.out.println("=== Enabled: " + label(mode) + " ===");
    DriverStation.reportWarning("Running: " + label(mode), false);
    if (mode == Mode.SELF_TEST) {
      for (SelfTest t : selfTests) t.start();
    }
    if ((mode == Mode.JOYSTICK || mode == Mode.APP) && !canTurn()) {
      String msg = kinematics == null ? "Turning is off: it needs at least 2 modules in Constants.kModules."
          : "Turning is off: the module positions in Constants.kModules aren't measured yet"
            + " (kCartPositionsMeasured = false), so the wheels would fight. Driving and pointing still work.";
      System.err.println(msg);
      DriverStation.reportWarning(msg, false);
    }
    joystickAngle = Rotation2d.kZero;
    straightenStart = (mode == Mode.JOYSTICK || mode == Mode.APP) ? Timer.getFPGATimestamp() : Double.NaN;
    // Ignore whatever command was left over from before this enable.
    double[] cmd = appCommand.get();
    appLastSeq = cmd.length >= 4 ? cmd[0] : Double.NaN;
    appFreshSince = Double.NEGATIVE_INFINITY;
  }

  @Override
  public void teleopPeriodic() {
    if (straighten()) return;
    switch (mode) {
      case READOUT -> {
        stopAll();
        printAngles();
      }
      case SELF_TEST -> {
        for (SelfTest t : selfTests) t.run();
      }
      case JOYSTICK -> joystick();
      case APP -> app();
    }
  }

  private double lastAnglePrint = Double.NEGATIVE_INFINITY;

  /**
   * Readout, once a second, in the Driver Station console (no dashboard needed). "robot" is the angle the program
   * uses (0 = forward, 90 = left); "raw" is the encoder itself (0 = where the jig zeroed it). With every wheel
   * pointing forward, all "robot" numbers should be near 0 (or 360).
   */
  private void printAngles() {
    double now = Timer.getFPGATimestamp();
    if (now - lastAnglePrint < 1.0) return;
    lastAnglePrint = now;
    StringBuilder line = new StringBuilder("Angles:");
    for (TestModule m : modules) {
      line.append(String.format("  %s robot %3.0f (raw %3.0f)", m.name(), m.angleDeg(),
          Math.toDegrees(m.rawAngleRad())));
    }
    System.out.println(line);
  }

  @Override
  public void teleopExit() {
    stopAll();
  }

  /**
   * Hold RB. Left stick drives any direction, right stick left/right turns (both at once works). A/B/X/Y point every
   * wheel at 0/90/180/270 deg (the zero check). Driving without turning moves every wheel the same way.
   */
  private void joystick() {
    if (!controller.getRightBumperButton()) {
      stopAll();
      return;
    }
    double pointDeg = -1;
    if (controller.getAButton()) pointDeg = 0;
    if (controller.getBButton()) pointDeg = 90;
    if (controller.getXButton()) pointDeg = 180;
    if (controller.getYButton()) pointDeg = 270;
    // Robot convention: +x forward (stick up), +y left (stick left), turn left = +. Sticks read up/left as -.
    if (pointDeg >= 0) driveAll(-controller.getLeftY(), -controller.getLeftX(), pointDeg);
    else drive(-controller.getLeftY(), -controller.getLeftX(), -controller.getRightX());
  }

  /** The test page: drag to drive, hold Turn left/right to turn, hold a direction button to point the wheels. */
  private void app() {
    double[] cmd = freshAppCommand();
    if (cmd == null) {
      stopAll();
      return;
    }
    if (cmd[3] >= 0) driveAll(cmd[1], cmd[2], cmd[3]);
    else drive(cmd[1], cmd[2], cmd.length >= 5 ? cmd[4] : 0);
  }

  /** Turning needs the module positions (it gives each wheel its own angle); without them only straight driving. */
  private boolean canTurn() {
    return kinematics != null && Constants.kCartPositionsMeasured;
  }

  /**
   * One drive for both modes. Turning: real swerve (cartDrive). No turn input (or turning off): every wheel the same
   * angle and speed, which is what cartDrive gives with no turn too. Nothing pressed: wheels stay where they point.
   */
  private void drive(double x, double y, double turn) {
    boolean moving = MathUtil.applyDeadband(Math.min(1.0, Math.hypot(x, y)), TestLimits.kDeadband) > 0;
    boolean turning = canTurn() && MathUtil.applyDeadband(MathUtil.clamp(turn, -1, 1), TestLimits.kDeadband) != 0;
    if (turning) {
      cartDrive(x, y, turn);
    } else if (moving) {
      driveAll(x, y, -1);
    } else {
      for (TestModule m : modules) m.setState(0, Rotation2d.fromDegrees(m.angleDeg()));
    }
  }

  /**
   * The phone's latest [seq, x, y, pointDeg, turn] (turn is optional), or null if it has stopped
   * sending (finger lifted, phone asleep, link closed): the caller must stop.
   */
  private double[] freshAppCommand() {
    double[] cmd = appCommand.get();
    double now = Timer.getFPGATimestamp();
    if (cmd.length >= 4 && cmd[0] != appLastSeq) {
      appLastSeq = cmd[0];
      appFreshSince = now;
    }
    if (cmd.length < 4 || now - appFreshSince > TestLimits.kAppTimeoutSec) return null;
    return cmd;
  }

  /**
   * Real swerve: x forward, y left, turn counter-clockwise, each -1..1 of the bench top speed.
   * WPILib works out every wheel's angle and speed from the module positions; when one wheel would
   * have to go faster than the cap, all of them are scaled down together so the motion keeps its shape.
   */
  private void cartDrive(double x, double y, double turn) {
    if (kinematics == null) {
      stopAll();
      return;
    }
    double mag = MathUtil.applyDeadband(Math.min(1.0, Math.hypot(x, y)), TestLimits.kDeadband);
    double scale = mag > 0 ? mag / Math.hypot(x, y) : 0;
    double w = MathUtil.applyDeadband(MathUtil.clamp(turn, -1, 1), TestLimits.kDeadband);
    ChassisSpeeds speeds = new ChassisSpeeds(x * scale * cartMaxSpeedMps, y * scale * cartMaxSpeedMps,
        w * TestLimits.kCartTurnScale * cartMaxOmega);
    // With zero speeds WPILib keeps each wheel's last angle, so they don't snap back to 0 on release.
    SwerveModuleState[] states = kinematics.toSwerveModuleStates(speeds);
    SwerveDriveKinematics.desaturateWheelSpeeds(states, cartMaxSpeedMps);
    for (int i = 0; i < modules.size(); i++) {
      modules.get(i).setState(states[i].speedMetersPerSecond / ModuleConstants.kDriveWheelFreeSpeedMps,
          states[i].angle);
    }
  }

  private static SwerveDriveKinematics makeKinematics() {
    if (Constants.kModules.size() < 2) return null;
    return new SwerveDriveKinematics(Constants.kModules.stream()
        .map(id -> new Translation2d(id.xMeters(), id.yMeters())).toArray(Translation2d[]::new));
  }

  /** Every module follows one stick: x forward, y left (-1..1); pointDeg >= 0 sets the angle. */
  private void driveAll(double x, double y, double pointDeg) {
    if (pointDeg >= 0) joystickAngle = Rotation2d.fromDegrees(pointDeg);
    double magnitude = MathUtil.applyDeadband(Math.min(1.0, Math.hypot(x, y)), TestLimits.kDeadband);
    if (magnitude > 0) joystickAngle = new Rotation2d(x, y);
    double percent = magnitude * TestLimits.kMaxDrivePercent;
    for (TestModule m : modules) m.setState(percent, joystickAngle);
  }

  private void stopAll() {
    for (TestModule m : modules) m.stop();
  }

  /** Scripted pass/fail test for one module. */
  private static final class SelfTest {
    private enum Step { DIRECTION, PAUSE, STEER, DRIVE, DONE, FAILED }

    private static final double[] kSteerTargetsDeg = {0, 90, 180, 270, 0};
    // {percent, seconds}: forward, stop, reverse, stop
    private static final double[][] kDriveScript = {
      {TestLimits.kScriptDrivePercent, 2.0}, {0, 1.0},
      {-TestLimits.kScriptDrivePercent, 2.0}, {0, 1.0},
    };

    private final TestModule module;
    private final Timer stepTimer = new Timer();
    private Step step = Step.DONE;
    private int index;
    private double startAngleRad;
    private double startMotorRot;
    private double directionPower;
    private double startDriveM;
    private double inToleranceSince;

    SelfTest(TestModule module) {
      this.module = module;
    }

    void start() {
      if (!module.configOk()) {
        fail("SPARKs did not configure (CAN ID / wiring)");
        return;
      }
      startAngleRad = module.angleRad();
      startMotorRot = module.turnMotorRotations();
      directionPower = 0.1;
      enter(Step.DIRECTION);
      report("running");
    }

    void run() {
      double t = stepTimer.get();
      switch (step) {
        case DIRECTION -> {
          // Small open-loop push. With the encoder inverted correctly, + output => + angle. A stiff module (new or
          // just repaired) may not move at 10 %, so after 0.6 s without movement it tries 20 % for another 0.6 s.
          double movedNow = Math.toDegrees(MathUtil.angleModulus(module.angleRad() - startAngleRad));
          double power = directionPower;
          module.steerPercent(power);
          if (module.turnStalled()) {
            fail("steering stalled: high current, module not turning. Check the NEO 550 phase"
                + " wires (red/black/white) and that the module turns freely by hand");
            return;
          }
          if (t > 0.6 && power < 0.15 && Math.abs(movedNow) <= 3) {
            directionPower = 0.2;   // didn't move at 10 % in 0.6 s: try 20 % until 1.2 s
          } else if ((t > 0.6 && Math.abs(movedNow) > 3) || t > 1.2) {
            double motorRot = module.turnMotorRotations() - startMotorRot;
            log(String.format("direction check: +%.1f output moved %.1f deg (steering motor turned %s)",
                power, movedNow, Double.isFinite(motorRot) ? String.format("%.1f rotations", motorRot) : "? - reading not available"));
            if (Math.abs(movedNow) <= 3) log("turn SPARK says:" + module.turnSparkReport());
            module.stop();
            if (power > 0.1 && Math.abs(movedNow) > 3) {
              log("note: needed 20 % to move; this module is stiffer than it should be. Check it turns freely by hand");
            }
            if (movedNow > 3) {
              enter(Step.PAUSE);
            } else if (movedNow < -3) {
              fail("encoder counts backwards: absolute encoder must be inverted (see README)");
            } else if (!Double.isFinite(motorRot)) {
              fail("the steering angle did not change, and the steering motor's own rotation count is not"
                  + " available to tell why: check the module turns freely by hand, the NEO 550's wires, and the"
                  + " encoder cable");
            } else if (Math.abs(motorRot) > 1.0) {
              fail("the steering motor turned but the absolute encoder reading did not change: encoder cable or"
                  + " adapter unplugged at the encoder or on top of the turn SPARK, the encoder not turning with the"
                  + " shaft, or the SPARK's data port set to alternate encoder");
            } else {
              fail("the steering motor did not turn even at 20 %: the module is binding (turn it by hand), or check"
                  + " the NEO 550's three power wires and its sensor cable into the turn SPARK, and that the"
                  + " drive/turn CAN IDs aren't swapped");
            }
          }
        }
        case PAUSE -> {
          module.stop();
          if (t > 0.5) {
            index = 0;
            inToleranceSince = -1;
            enter(Step.STEER);
          }
        }
        case STEER -> {
          double target = Math.toRadians(kSteerTargetsDeg[index]);
          module.steerTo(target);
          if (module.turnStalled()) {
            fail("steering stalled: high current, module not turning. Check the NEO 550 phase"
                + " wires and that the module turns freely");
            return;
          }
          module.drivePercent(0);
          double err = Math.abs(module.angleErrorDeg(target));
          if (err < TestLimits.kSteerToleranceDeg) {
            if (inToleranceSince < 0) inToleranceSince = t;
            if (t - inToleranceSince > 0.3) {
              log(String.format("steer %3.0f deg OK (%.1f s, error %.1f deg)",
                  kSteerTargetsDeg[index], t, err));
              index++;
              inToleranceSince = -1;
              if (index == kSteerTargetsDeg.length) {
                index = 0;
                startDriveM = module.drivePositionMeters();
                enter(Step.DRIVE);
              } else {
                stepTimer.restart();
              }
            }
          } else {
            inToleranceSince = -1;
            if (t > TestLimits.kSteerTimeoutSec) {
              fail(String.format("steer to %.0f deg timed out, still %.1f deg off",
                  kSteerTargetsDeg[index], err));
            }
          }
        }
        case DRIVE -> {
          module.steerTo(0);
          module.drivePercent(kDriveScript[index][0]);
          if (module.stalled()) {
            fail("drive stalled: the wheel would not turn. Check the drive train spins freely by hand");
            return;
          }
          if (t > kDriveScript[index][1]) {
            double moved = module.drivePositionMeters() - startDriveM;
            if (kDriveScript[index][0] != 0) {
              log(String.format("drive %+.0f%%: encoder moved %+.3f m",
                  kDriveScript[index][0] * 100, moved));
              if (Math.abs(moved) < 0.01) {
                fail("drive encoder did not move: drive motor not spinning or wrong CAN ID");
                return;
              }
            }
            startDriveM = module.drivePositionMeters();
            index++;
            if (index == kDriveScript.length) {
              module.stop();
              step = Step.DONE;
              report("PASS");
            } else {
              stepTimer.restart();
            }
          }
        }
        case DONE, FAILED -> module.stop();
      }
    }

    private void enter(Step next) {
      step = next;
      stepTimer.restart();
    }

    private void fail(String why) {
      module.stop();
      step = Step.FAILED;
      report("FAIL: " + why);
    }

    private void report(String result) {
      log(result);
      SmartDashboard.putString("Result/" + module.name(), result);
    }

    private void log(String msg) {
      System.out.println("[Module " + module.name() + "] " + msg);
    }
  }
}
