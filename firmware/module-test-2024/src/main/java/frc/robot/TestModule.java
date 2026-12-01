package frc.robot;

import com.revrobotics.AbsoluteEncoder;
import com.revrobotics.CANSparkBase.ControlType;
import com.revrobotics.CANSparkBase.IdleMode;
import com.revrobotics.CANSparkBase.SoftLimitDirection;
import com.revrobotics.CANSparkLowLevel.MotorType;
import com.revrobotics.CANSparkMax;
import com.revrobotics.REVLibError;
import com.revrobotics.RelativeEncoder;
import com.revrobotics.SparkAbsoluteEncoder;
import com.revrobotics.SparkLimitSwitch;
import com.revrobotics.SparkPIDController;
import edu.wpi.first.math.MathUtil;
import edu.wpi.first.math.geometry.Rotation2d;
import edu.wpi.first.wpilibj.Timer;
import edu.wpi.first.wpilibj.smartdashboard.SmartDashboard;
import frc.robot.Constants.ModuleConstants;
import frc.robot.Constants.TestLimits;

/**
 * One MAXSwerve module (NEO drive on a SPARK MAX, NEO 550 turn on a SPARK MAX, Through Bore
 * absolute encoder plugged into the turn SPARK's data port).
 *
 * <p>2024 version: WPILib 2024 + REVLib 2024, for SPARK MAX firmware 24.x (the firmware the Pi
 * route needs). Same behaviour as firmware/module-test (2026); only the REV calls differ.
 *
 * <p>Deliberately NO restoreFactoryDefaults(): it can wipe the absolute encoder zero offset set in
 * REV Hardware Client. Every setting the module needs is set explicitly instead.
 */
public class TestModule {
  private final String name;
  private final CANSparkMax drive;
  private final CANSparkMax turn;
  private final RelativeEncoder driveEncoder;
  private final AbsoluteEncoder turnEncoder;
  private final SparkPIDController turnController;

  /** Robot-frame direction of the wheel when the encoder reads 0 (see Constants.ModuleId). */
  private final double zeroPointsRad;

  private boolean configOk = true;
  private double stallSince = -1;
  private boolean stalled = false;
  private double turnStallSince = -1;
  private boolean turnStalled = false;

  public TestModule(Constants.ModuleId id) {
    this.name = id.name();
    this.zeroPointsRad = Math.toRadians(id.zeroPointsDeg());
    int driveCanId = id.driveCanId();
    int turnCanId = id.turnCanId();
    drive = new CANSparkMax(driveCanId, MotorType.kBrushless);
    turn = new CANSparkMax(turnCanId, MotorType.kBrushless);

    driveEncoder = drive.getEncoder();
    turnEncoder = turn.getAbsoluteEncoder(SparkAbsoluteEncoder.Type.kDutyCycle);
    turnController = turn.getPIDController();

    configOk = applyConfig(true);
    driveEncoder.setPosition(0);
  }

  /** Sends every setting to both SPARKs. False if either didn't answer (CAN wiring, power, wrong ID). */
  /** persist = also save to the SPARK's memory (only allowed while disabled on firmware 25). */
  private boolean applyConfig(boolean persist) {
    boolean ok = true;
    double metersPerMotorRev = ModuleConstants.kWheelDiameterMeters * Math.PI
        / ModuleConstants.kDrivingMotorReduction;
    ok &= check(drive.setIdleMode(IdleMode.kBrake), "drive idle mode");
    // No limit switches or soft limits on a swerve module: never let one block a motor.
    ok &= check(drive.getForwardLimitSwitch(SparkLimitSwitch.Type.kNormallyOpen).enableLimitSwitch(false), "drive fwd limit off");
    ok &= check(drive.getReverseLimitSwitch(SparkLimitSwitch.Type.kNormallyOpen).enableLimitSwitch(false), "drive rev limit off");
    ok &= check(drive.enableSoftLimit(SoftLimitDirection.kForward, false), "drive fwd soft limit off");
    ok &= check(drive.enableSoftLimit(SoftLimitDirection.kReverse, false), "drive rev soft limit off");
    ok &= check(drive.setSmartCurrentLimit(TestLimits.kBenchDriveCurrentLimitAmps), "drive current limit");
    ok &= check(driveEncoder.setPositionConversionFactor(metersPerMotorRev), "drive position factor"); // meters
    ok &= check(driveEncoder.setVelocityConversionFactor(metersPerMotorRev / 60.0), "drive velocity factor"); // m/s

    double radiansPerRev = 2 * Math.PI;
    ok &= check(turn.setIdleMode(IdleMode.kBrake), "turn idle mode");
    // The limit-switch inputs share the top port with the encoder adapter. A wrong adapter or wiring can make them
    // read "pressed", and the SPARK then refuses to turn the motor. There are no limit switches here: turn them off.
    ok &= check(turn.getForwardLimitSwitch(SparkLimitSwitch.Type.kNormallyOpen).enableLimitSwitch(false), "turn fwd limit off");
    ok &= check(turn.getReverseLimitSwitch(SparkLimitSwitch.Type.kNormallyOpen).enableLimitSwitch(false), "turn rev limit off");
    ok &= check(turn.enableSoftLimit(SoftLimitDirection.kForward, false), "turn fwd soft limit off");
    ok &= check(turn.enableSoftLimit(SoftLimitDirection.kReverse, false), "turn rev soft limit off");
    ok &= check(turn.setSmartCurrentLimit(ModuleConstants.kTurnCurrentLimitAmps), "turn current limit");
    // The MAXSwerve output shaft turns opposite to the steering motor. Without this the position
    // loop has positive feedback and the module spins forever.
    ok &= check(turnEncoder.setInverted(true), "turn encoder inverted");
    ok &= check(turnEncoder.setPositionConversionFactor(radiansPerRev), "turn position factor"); // radians
    ok &= check(turnEncoder.setVelocityConversionFactor(radiansPerRev / 60.0), "turn velocity factor"); // rad/s
    ok &= check(turnController.setFeedbackDevice(turnEncoder), "turn feedback sensor");
    ok &= check(turnController.setP(1), "turn P");
    ok &= check(turnController.setI(0), "turn I");
    ok &= check(turnController.setD(0), "turn D");
    ok &= check(turnController.setFF(0), "turn FF");
    // Bench test: cap steering output so a wrong setting can't whip cables around.
    ok &= check(turnController.setOutputRange(-0.5, 0.5), "turn output range");
    // Take the short way through 0 (350 deg -> 10 deg turns 20 deg, not 340).
    ok &= check(turnController.setPositionPIDWrappingEnabled(true), "turn wrapping");
    ok &= check(turnController.setPositionPIDWrappingMinInput(0), "turn wrapping min");
    ok &= check(turnController.setPositionPIDWrappingMaxInput(radiansPerRev), "turn wrapping max");

    // Keep the settings through a power cycle. The zero offset set in Hardware Client is untouched.
    if (persist) {
      ok &= check(drive.burnFlash(), "drive burn flash");
      ok &= check(turn.burnFlash(), "turn burn flash");
    }
    return ok;
  }

  private boolean check(REVLibError err, String which) {
    if (err != REVLibError.kOk) {
      System.err.printf("[%s] SPARK setting '%s' failed: %s (check CAN ID / wiring)%n",
          name, which, err);
      return false;
    }
    return true;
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
    if (turn.getForwardLimitSwitch(SparkLimitSwitch.Type.kNormallyOpen).isPressed()) r.append(" forward limit switch input reads PRESSED;");
    if (turn.getReverseLimitSwitch(SparkLimitSwitch.Type.kNormallyOpen).isPressed()) r.append(" reverse limit switch input reads PRESSED;");
    if (turn.getFaults() != 0) r.append(String.format(" the SPARK reports faults (bits 0x%04X, see REV Hardware Client);", turn.getFaults()));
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
    turnController.setReference(MathUtil.inputModulus(targetRad - zeroPointsRad, 0, 2 * Math.PI),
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
      System.err.printf("[Module %s] STEERING STALLED: %.0f A with the module not turning. Turn motor"
          + " shut off. Check the NEO 550's three phase wires match colour for colour, and that"
          + " the module turns freely by hand.%n", name, turn.getOutputCurrent());
    }
    if (turnStalled) turn.stopMotor();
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

  /** Allow driving again (each enable). */
  public void clearStall() {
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
    // WPILib 2024 has no SwerveModuleState.optimize()/cosineScale() instance methods: done here.
    double current = angleRad();
    double target = angle.getRadians();
    if (Math.abs(MathUtil.angleModulus(target - current)) > Math.PI / 2) {   // never turn more than 90 deg
      target += Math.PI;
      percent = -percent;
    }
    percent *= Math.max(0, Math.cos(MathUtil.angleModulus(target - current)));   // less drive while still turning
    steerTo(target);
    drivePercent(percent);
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
    SmartDashboard.putBoolean(p + "DriveFault", drive.getFaults() != 0);
    SmartDashboard.putBoolean(p + "TurnFault", turn.getFaults() != 0);
    SmartDashboard.putBoolean(p + "Stalled", stalled || turnStalled);
    SmartDashboard.putBoolean(p + "TurnStalled", turnStalled);
  }
}
