package frc.robot;

import com.revrobotics.AbsoluteEncoder;
import com.revrobotics.PersistMode;
import com.revrobotics.REVLibError;
import com.revrobotics.RelativeEncoder;
import com.revrobotics.ResetMode;
import com.revrobotics.spark.FeedbackSensor;
import com.revrobotics.spark.SparkBase.ControlType;
import com.revrobotics.spark.SparkClosedLoopController;
import com.revrobotics.spark.SparkLowLevel.MotorType;
import com.revrobotics.spark.SparkMax;
import com.revrobotics.spark.config.AbsoluteEncoderConfig;
import com.revrobotics.spark.config.SparkBaseConfig.IdleMode;
import com.revrobotics.spark.config.SparkMaxConfig;
import edu.wpi.first.math.MathUtil;
import edu.wpi.first.math.geometry.Rotation2d;
import edu.wpi.first.math.kinematics.SwerveModuleState;
import edu.wpi.first.wpilibj.Timer;
import edu.wpi.first.wpilibj.smartdashboard.SmartDashboard;
import frc.robot.Constants.ModuleConstants;
import frc.robot.Constants.TestLimits;

/**
 * One MAXSwerve module (NEO drive on a SPARK MAX, NEO 550 turn on a SPARK MAX, Through Bore
 * absolute encoder plugged into the turn SPARK's data port).
 *
 * <p>Configuration matches REV's 2026 MAXSwerve template, except the drive motor runs open loop
 * (percent output) so the bench test does not depend on velocity PID tuning.
 */
public class TestModule {
  private final String name;
  private final SparkMax drive;
  private final SparkMax turn;
  private final RelativeEncoder driveEncoder;
  private final AbsoluteEncoder turnEncoder;
  private final SparkClosedLoopController turnController;

  /** Robot-frame direction of the wheel when the encoder reads 0 (see Constants.ModuleId). */
  private final double zeroPointsRad;

  private final boolean encoderV2;
  private boolean configOk = true;
  private double stallSince = -1;
  private boolean stalled = false;
  private double turnStallSince = -1;
  private boolean turnStalled = false;
  /** True while a jam has put this module's motors in coast (free-wheeling, like a caster). */
  private boolean coasting = false;

  public TestModule(Constants.ModuleId id) {
    this.name = id.name();
    this.zeroPointsRad = Math.toRadians(id.zeroPointsDeg());
    this.encoderV2 = id.encoderV2();
    int driveCanId = id.driveCanId();
    int turnCanId = id.turnCanId();
    drive = new SparkMax(driveCanId, MotorType.kBrushless);
    turn = new SparkMax(turnCanId, MotorType.kBrushless);

    driveEncoder = drive.getEncoder();
    turnEncoder = turn.getAbsoluteEncoder();
    turnController = turn.getClosedLoopController();
    configOk = applyConfig(true);
    driveEncoder.setPosition(0);
  }

  /** Sends every setting to both SPARKs. False if either didn't answer (CAN wiring, power, wrong ID). */
  /** persist = also save to the SPARK's memory (only allowed while disabled on firmware 25). */
  private boolean applyConfig(boolean persist) {
    boolean ok = true;
    SparkMaxConfig driveConfig = new SparkMaxConfig();
    double metersPerMotorRev = ModuleConstants.kWheelDiameterMeters * Math.PI
        / ModuleConstants.kDrivingMotorReduction;
    driveConfig.idleMode(IdleMode.kBrake).smartCurrentLimit(TestLimits.kBenchDriveCurrentLimitAmps);
    // No limit switches or soft limits on a swerve module: never let one block a motor.
    driveConfig.limitSwitch.forwardLimitSwitchEnabled(false).reverseLimitSwitchEnabled(false);
    driveConfig.softLimit.forwardSoftLimitEnabled(false).reverseSoftLimitEnabled(false);
    driveConfig.encoder
        .positionConversionFactor(metersPerMotorRev) // meters
        .velocityConversionFactor(metersPerMotorRev / 60.0); // meters per second

    SparkMaxConfig turnConfig = new SparkMaxConfig();
    double radiansPerRev = 2 * Math.PI;
    turnConfig.idleMode(IdleMode.kBrake).smartCurrentLimit(ModuleConstants.kTurnCurrentLimitAmps);
    // The limit-switch inputs share the top port with the encoder adapter. A wrong adapter or wiring can make them
    // read "pressed", and the SPARK then refuses to turn the motor. There are no limit switches here: turn them off.
    turnConfig.limitSwitch.forwardLimitSwitchEnabled(false).reverseLimitSwitchEnabled(false);
    turnConfig.softLimit.forwardSoftLimitEnabled(false).reverseSoftLimitEnabled(false);
    turnConfig.absoluteEncoder
        // Encoder type first, so nothing in the preset can undo the settings after it.
        .apply(encoderV2
            ? AbsoluteEncoderConfig.Presets.REV_ThroughBoreEncoderV2
            : AbsoluteEncoderConfig.Presets.REV_ThroughBoreEncoder)
        // The MAXSwerve output shaft turns opposite to the steering motor. Without this the
        // position loop has positive feedback and the module spins forever.
        .inverted(true)
        .positionConversionFactor(radiansPerRev) // radians
        .velocityConversionFactor(radiansPerRev / 60.0); // radians per second
    // The self test reads the steering motor's own rotation count: make sure the SPARK always sends it.
    turnConfig.signals.primaryEncoderPositionAlwaysOn(true).primaryEncoderPositionPeriodMs(20);
    turnConfig.closedLoop
        .feedbackSensor(FeedbackSensor.kAbsoluteEncoder)
        .pid(1, 0, 0)
        // Bench test: cap steering output so a wrong setting can't whip cables around.
        .outputRange(-0.5, 0.5)
        // Take the short way through 0 (350 deg -> 10 deg turns 20 deg, not 340).
        .positionWrappingEnabled(true)
        .positionWrappingInputRange(0, radiansPerRev);

    // The zero offset set with REV Hardware Client (Set Zero Offset) survives this reset.
    ok &= check(drive.configure(driveConfig, ResetMode.kResetSafeParameters,
        persist ? PersistMode.kPersistParameters : PersistMode.kNoPersistParameters), "drive");
    ok &= check(turn.configure(turnConfig, ResetMode.kResetSafeParameters,
        persist ? PersistMode.kPersistParameters : PersistMode.kNoPersistParameters), "turn");

    return ok;
  }

  private boolean check(REVLibError err, String which) {
    if (err != REVLibError.kOk) {
      System.err.printf("[%s] %s SPARK configure failed: %s (check CAN ID / wiring)%n",
          name, which, err);
      return false;
    }
    return true;
  }

  /**
   * This module's state for the laptop mirror / phone app (2026-12-10), 8 numbers: angle (deg, 0 = forward, + = left),
   * wheel speed (m/s, signed), drive amps, steering amps, hottest motor (deg C), drive jammed (1/0), steering jammed
   * (1/0), answering on CAN (1/0).
   */
  public double[] appStatus() {
    double a = MathUtil.inputModulus(angleDeg(), -180, 180);
    return new double[] {a, driveEncoder.getVelocity(), drive.getOutputCurrent(), turn.getOutputCurrent(),
        Math.max(drive.getMotorTemperature(), turn.getMotorTemperature()), stalled ? 1 : 0, turnStalled ? 1 : 0,
        configOk ? 1 : 0};
  }

  public String name() {
    return name;
  }

  /** False if a SPARK did not answer during configuration (wrong CAN ID, CAN break, no power). */
  public boolean configOk() {
    return configOk;
  }

  /**
   * Tries the settings again if they failed last time (a SPARK that was late on CAN or rebooted). Called on every
   * enable. Until it succeeds, this module never drives or steers: half-configured steering doesn't work and would
   * make the module fight the others.
   */
  public boolean retryConfigIfNeeded(boolean enabled) {
    // Firmware 25 refuses to save settings while the robot is enabled, so then just apply them for this session.
    if (!configOk) configOk = applyConfig(!enabled);
    return configOk;
  }

  /**
   * Module angle in robot terms, radians 0..2pi: 0 = the wheel points forward, pi/2 = left. This is the encoder
   * reading turned by the module's zeroPointsDeg, so every module agrees whichever way it's bolted on.
   */
  public double angleRad() {
    return MathUtil.inputModulus(rawAngleRad() + zeroPointsRad, 0, 2 * Math.PI);
  }

  /**
   * Steering motor rotations from the NEO 550's own built-in sensor (not the absolute encoder). Lets the self test
   * tell "motor didn't turn" from "motor turned but the absolute encoder didn't see it".
   */
  public double turnMotorRotations() {
    double r = turn.getEncoder().getPosition();
    return Double.isFinite(r) ? r : Double.NaN;   // NaN = no reading yet: callers say "not available"
  }

  /** What the turn SPARK itself reports that could stop its motor, for the self test's failure message. */
  public String turnSparkReport() {
    StringBuilder r = new StringBuilder();
    if (turn.getForwardLimitSwitch().isPressed()) r.append(" forward limit switch input reads PRESSED;");
    if (turn.getReverseLimitSwitch().isPressed()) r.append(" reverse limit switch input reads PRESSED;");
    if (turn.hasActiveFault()) r.append(" the SPARK reports an active fault (see REV Hardware Client);");
    if (turn.hasActiveWarning()) r.append(" the SPARK reports a warning;");
    r.append(String.format(" applied output %.2f, current %.1f A", turn.getAppliedOutput(), turn.getOutputCurrent()));
    return r.toString();
  }

  /** What the absolute encoder itself reports, radians 0..2pi (0 = where it was zeroed). */
  public double rawAngleRad() {
    return turnEncoder.getPosition();
  }

  /** Angular velocity of the module in rad/s, from the absolute encoder. */
  public double angleVelocityRadPerSec() {
    return turnEncoder.getVelocity();
  }

  public double angleDeg() {
    return Math.toDegrees(angleRad());
  }

  /** Shortest signed distance from the current angle to {@code targetRad}, in degrees. */
  public double angleErrorDeg(double targetRad) {
    return Math.toDegrees(MathUtil.angleModulus(targetRad - angleRad()));
  }

  /** Closed-loop steer to a robot-frame angle (radians, any range). Drive is left as is. */
  public void steerTo(double targetRad) {
    if (!configOk) { turn.stopMotor(); return; }
    if (turnGuard()) return;
    // The SPARK works in encoder terms, so take the module's zero direction back off.
    turnController.setSetpoint(MathUtil.inputModulus(targetRad - zeroPointsRad, 0, 2 * Math.PI),
        ControlType.kPosition);
  }

  /** Open-loop steer. Only for the direction check. */
  public void steerPercent(double percent) {
    if (!configOk) { turn.stopMotor(); return; }
    if (turnGuard()) return;
    turn.set(MathUtil.clamp(percent, -0.2, 0.2));
  }

  /**
   * Open-loop drive, always clamped to {@link TestLimits#kMaxDrivePercent}. Shuts the drive off
   * (until {@link #clearStall()}) if the wheel is jammed: see {@link TestLimits#kStallAmps}.
   */
  public void drivePercent(double percent) {
    if (!configOk) { drive.stopMotor(); return; }
    double out = MathUtil.clamp(percent, -TestLimits.kMaxDrivePercent, TestLimits.kMaxDrivePercent);
    boolean pushing = Math.abs(out) > 0.02
        && Math.abs(driveEncoder.getVelocity()) < TestLimits.kStallSpeedMps
        && drive.getOutputCurrent() > TestLimits.kStallAmps;
    double now = Timer.getFPGATimestamp();
    if (!pushing) {
      stallSince = -1;
    } else if (stallSince < 0) {
      stallSince = now;
    } else if (!stalled && now - stallSince > TestLimits.kStallSec) {
      stalled = true;
      System.err.printf("[Module %s] DRIVE STALLED: %.0f A with the wheel not turning. Drive shut off."
          + " Disable, remove power and check the drive train turns freely by hand.%n",
          name, drive.getOutputCurrent());
    }
    if (stalled) {
      goLoose();
      drive.stopMotor();
    } else {
      drive.set(out);
    }
  }

  /**
   * Steering stall cut-off: the turn motor is driven but the module barely turns while the NEO 550
   * draws more than {@link TestLimits#kTurnStallAmps} for {@link TestLimits#kStallSec}. That is a
   * jammed module, or a turn motor with two phase wires swapped (it buzzes instead of turning and
   * cooks within seconds). Returns true, with the turn motor stopped, once it has tripped.
   */
  private boolean turnGuard() {
    boolean pushing = Math.abs(turn.getAppliedOutput()) > 0.05
        && Math.abs(turnEncoder.getVelocity()) < TestLimits.kTurnStallRadPerSec
        && turn.getOutputCurrent() > TestLimits.kTurnStallAmps;
    double now = Timer.getFPGATimestamp();
    if (!pushing) {
      turnStallSince = -1;
    } else if (turnStallSince < 0) {
      turnStallSince = now;
    } else if (!turnStalled && now - turnStallSince > TestLimits.kStallSec) {
      turnStalled = true;
      System.err.printf("[Module %s] STEERING STALLED: %.0f A with the module not turning. Turn and"
          + " drive motors shut off until you disable and enable again. Check the NEO 550's three phase wires match colour for colour, and that"
          + " the module turns freely by hand.%n", name, turn.getOutputCurrent());
    }
    if (turnStalled) {
      goLoose();
      turn.stopMotor();
    }
    return turnStalled;
  }

  /** True once the steering has been shut off for stalling. */
  public boolean turnStalled() {
    return turnStalled;
  }

  /** True once the drive has been shut off for stalling. */
  public boolean stalled() {
    return stalled;
  }

  /**
   * A jammed module goes LOOSE: both motors in coast, so the wheel rolls and swivels freely like a caster instead of
   * braking, and the other modules can still push the desk without dragging it. Owner's request 2026-12-10.
   * Only sent once per jam, and not saved to the SPARK (it can't save while enabled): a power cycle or the next
   * enable puts brake back.
   */
  private void goLoose() {
    if (coasting) return;
    coasting = true;
    SparkMaxConfig loose = new SparkMaxConfig();
    loose.idleMode(IdleMode.kCoast);
    drive.configureAsync(loose, ResetMode.kNoResetSafeParameters, PersistMode.kNoPersistParameters);
    turn.configureAsync(loose, ResetMode.kNoResetSafeParameters, PersistMode.kNoPersistParameters);
    System.err.printf("[Module %s] Jammed: drive and steering motors set to COAST (loose, like a caster)."
        + " Brake comes back on the next enable.%n", name);
  }

  /** Brake again after a jam (on the next enable). */
  private void brakeAgain() {
    if (!coasting) return;
    coasting = false;
    SparkMaxConfig hold = new SparkMaxConfig();
    hold.idleMode(IdleMode.kBrake);
    drive.configureAsync(hold, ResetMode.kNoResetSafeParameters, PersistMode.kNoPersistParameters);
    turn.configureAsync(hold, ResetMode.kNoResetSafeParameters, PersistMode.kNoPersistParameters);
  }

  /** Allow driving again (each enable). */
  public void clearStall() {
    brakeAgain();
    stalled = false;
    stallSince = -1;
    turnStalled = false;
    turnStallSince = -1;
  }

  /**
   * Point the wheel at {@code angle} and drive at {@code percent}, flipping the wheel instead of
   * turning more than 90 deg, and scaling drive by how well the wheel is aligned.
   */
  public void setState(double percent, Rotation2d angle) {
    if (turnStalled) {
      // Steering jammed: the wheel can't point where it's asked, so it must not drive either (it would push the
      // desk sideways). Stays off until clearStall() (disable, then enable again). Found 2026-12-09 with the
      // zeroing tool left on FL: left/right kept the drive spinning after the steering cut out.
      stop();
      return;
    }
    SwerveModuleState state = new SwerveModuleState(percent, angle);
    Rotation2d current = new Rotation2d(angleRad());
    state.optimize(current);
    state.cosineScale(current);
    steerTo(state.angle.getRadians());
    drivePercent(state.speedMetersPerSecond);
  }

  public void stop() {
    drive.stopMotor();
    turn.stopMotor();
  }

  public double drivePositionMeters() {
    return driveEncoder.getPosition();
  }

  public void publish() {
    String p = name + "/";
    SmartDashboard.putBoolean(p + "ConfigOK", configOk);
    SmartDashboard.putNumber(p + "AngleDeg", angleDeg());
    SmartDashboard.putNumber(p + "RawEncoderDeg", Math.toDegrees(rawAngleRad()));
    SmartDashboard.putNumber(p + "DrivePosM", driveEncoder.getPosition());
    SmartDashboard.putNumber(p + "DriveVelMps", driveEncoder.getVelocity());
    SmartDashboard.putNumber(p + "DriveAmps", drive.getOutputCurrent());
    SmartDashboard.putNumber(p + "TurnAmps", turn.getOutputCurrent());
    SmartDashboard.putNumber(p + "DriveTempC", drive.getMotorTemperature());
    SmartDashboard.putNumber(p + "TurnTempC", turn.getMotorTemperature());
    SmartDashboard.putNumber(p + "BusVolts", drive.getBusVoltage());
    SmartDashboard.putBoolean(p + "DriveFault", drive.hasActiveFault());
    SmartDashboard.putBoolean(p + "TurnFault", turn.hasActiveFault());
    SmartDashboard.putBoolean(p + "Stalled", stalled || turnStalled);
    SmartDashboard.putBoolean(p + "TurnStalled", turnStalled);
    SmartDashboard.putBoolean(p + "Loose", coasting);
  }
}
