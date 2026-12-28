import type { CornerDeltaReport, SessionSummary, SetupSheet, SplitReportData } from "../types/telemetry";

function fmtTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const r = sec - m * 60;
  return `${m}:${r < 10 ? "0" : ""}${r.toFixed(3)}`;
}

/** Generate a clean CSV engineering debrief export string. */
export function buildDebriefCsv(
  session: SessionSummary,
  splits: SplitReportData | null,
  corners: CornerDeltaReport[],
  setupSheet?: SetupSheet | null,
): string {
  const lines: string[] = [];
  lines.push(`Driver Studio Engineering Debrief,${session.name},${session.track_name},${session.vehicle_profile}`);
  lines.push("");

  if (splits) {
    lines.push("SPLIT TIMES REPORT");
    lines.push("Lap,Type,LapTime(s),S1(s),S2(s),S3(s),MaxSpeed(km/h)");
    for (const l of splits.laps) {
      lines.push(
        `${l.lap_number},${l.lap_type},${l.lap_time_s.toFixed(3)},${l.sector_times_s[0].toFixed(3)},${l.sector_times_s[1].toFixed(3)},${l.sector_times_s[2].toFixed(3)},${l.max_speed_kmh.toFixed(1)}`,
      );
    }
    lines.push(`Theoretical Best,,${splits.theoretical_best_s.toFixed(3)},${splits.best_s1.toFixed(3)},${splits.best_s2.toFixed(3)},${splits.best_s3.toFixed(3)},`);
    lines.push("");
  }

  if (corners.length > 0) {
    lines.push("CORNER TIME LOSS DETECTIVE");
    lines.push("Corner,Start(m),End(m),RefApex(km/h),CompApex(km/h),BrakeDelta(m),TimeLoss(s),Insight");
    for (const c of corners) {
      lines.push(
        `"${c.corner_name}",${c.start_dist_m.toFixed(0)},${c.end_dist_m.toFixed(0)},${c.ref_min_speed_kmh.toFixed(1)},${c.comp_min_speed_kmh.toFixed(1)},${c.brake_point_delta_m.toFixed(1)},${c.time_loss_s.toFixed(3)},"${c.insight}"`,
      );
    }
  }

  if (setupSheet) {
    lines.push("");
    lines.push("ACTIVE SETUP SHEET");
    lines.push("Run,TrackTemp(C),Fuel(kg),FrontWing(deg),RearWing(deg),FrontSpring(N/mm),RearSpring(N/mm),FrontARB,RearARB,Feedback");
    lines.push(
      `"${setupSheet.runLabel}",${setupSheet.trackTempC},${setupSheet.fuelLoadKg},${setupSheet.frontWingDeg},${setupSheet.rearWingDeg},${setupSheet.frontSpringNmm},${setupSheet.rearSpringNmm},"${setupSheet.frontArb}","${setupSheet.rearArb}","${setupSheet.driverFeedback}"`,
    );
  }

  return lines.join("\n");
}

export function downloadTextFile(filename: string, content: string, mime = "text/csv;charset=utf-8;"): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** Open a crisp print-ready FIA Pilot Debrief HTML view for one-click PDF saving. */
export function openPrintableDebriefPdf(
  session: SessionSummary,
  splits: SplitReportData | null,
  corners: CornerDeltaReport[],
  notes: string,
  setupSheet?: SetupSheet | null,
): void {
  const win = window.open("", "_blank", "width=960,height=720");
  if (!win) return;

  const cornerRows = corners
    .map(
      (c) => `<tr>
        <td>${c.corner_name}</td>
        <td>${c.ref_min_speed_kmh.toFixed(1)}</td>
        <td>${c.comp_min_speed_kmh.toFixed(1)}</td>
        <td>${c.brake_point_delta_m >= 0 ? "+" : ""}${c.brake_point_delta_m.toFixed(0)} m</td>
        <td style="font-weight:700;color:${c.time_loss_s <= 0 ? "#0a7a33" : "#c41212"}">${c.time_loss_s >= 0 ? "+" : ""}${c.time_loss_s.toFixed(3)} s</td>
        <td>${c.insight}</td>
      </tr>`,
    )
    .join("");

  const splitRows = (splits?.laps ?? [])
    .map(
      (l) => `<tr>
        <td>L${l.lap_number}</td>
        <td>${l.lap_type}</td>
        <td>${fmtTime(l.lap_time_s)}</td>
        <td>${l.sector_times_s[0].toFixed(3)}</td>
        <td>${l.sector_times_s[1].toFixed(3)}</td>
        <td>${l.sector_times_s[2].toFixed(3)}</td>
        <td>${l.max_speed_kmh.toFixed(1)} km/h</td>
      </tr>`,
    )
    .join("");

  win.document.write(`<!doctype html>
  <html lang="en"><head><meta charset="utf-8"/>
  <title>Driver Studio — Pilot Debrief Report</title>
  <style>
    body{font-family:Inter,Segoe UI,sans-serif;color:#111;margin:28px;font-size:12px}
    h1{margin:0 0 4px;font-size:20px} h2{margin:20px 0 8px;font-size:14px;border-bottom:2px solid #0047b3;padding-bottom:3px}
    .meta{color:#4b5563;margin-bottom:14px}
    table{width:100%;border-collapse:collapse;margin-bottom:12px}
    th,td{border:1px solid #cbd5e1;padding:6px 8px;text-align:left}
    th{background:#f1f5f9;font-size:11px;text-transform:uppercase}
    .notes{background:#f8fafc;border:1px solid #cbd5e1;padding:10px;white-space:pre-wrap}
  </style></head><body>
    <h1>Driver Studio — Pilot &amp; Race Engineer Debrief</h1>
    <div class="meta"><strong>${session.name}</strong> · ${session.track_name} · Profile: ${session.vehicle_profile}</div>
    ${splits ? `<p><strong>Actual Best:</strong> ${fmtTime(splits.actual_best_s)} &nbsp;|&nbsp; <strong>Theoretical Best:</strong> ${fmtTime(splits.theoretical_best_s)} &nbsp;|&nbsp; <strong>Potential Gain:</strong> ${splits.potential_gain_s.toFixed(3)} s</p>` : ""}
    <h2>FIA Split Times Report</h2>
    <table><thead><tr><th>Lap</th><th>Type</th><th>Lap Time</th><th>S1</th><th>S2</th><th>S3</th><th>Vmax</th></tr></thead><tbody>${splitRows}</tbody></table>
    <h2>Corner-by-Corner Time Loss Detective</h2>
    <table><thead><tr><th>Corner</th><th>Ref Apex</th><th>Comp Apex</th><th>Brake Delta</th><th>Time Loss</th><th>Coaching Insight</th></tr></thead><tbody>${cornerRows}</tbody></table>
    ${setupSheet ? `<h2>Active Car Setup — ${setupSheet.runLabel}</h2><table><tbody><tr><th>Track / Ambient</th><td>${setupSheet.trackTempC}°C / ${setupSheet.ambientTempC}°C</td><th>Fuel Load</th><td>${setupSheet.fuelLoadKg} kg</td></tr><tr><th>Front / Rear Wing</th><td>${setupSheet.frontWingDeg}° / ${setupSheet.rearWingDeg}°</td><th>Springs (F/R)</th><td>${setupSheet.frontSpringNmm} / ${setupSheet.rearSpringNmm} N/mm</td></tr><tr><th>ARB (F/R)</th><td>${setupSheet.frontArb} / ${setupSheet.rearArb}</td><th>Camber (F/R)</th><td>${setupSheet.camberF}° / ${setupSheet.camberR}°</td></tr><tr><th>Hot Press (FL/FR/RL/RR)</th><td colspan="3">${setupSheet.hotPressFl} / ${setupSheet.hotPressFr} / ${setupSheet.hotPressRl} / ${setupSheet.hotPressRr} bar</td></tr></tbody></table>` : ""}
    <h2>Engineer Notes</h2>
    <div class="notes">${notes || "No additional debrief notes recorded."}</div>
  </body></html>`);
  win.document.close();
  win.focus();
  win.print();
}

/** Generate a realistic 3-lap downloadable telemetry CSV sample for drag-and-drop testing. */
export function buildSampleTelemetryCsv(): string {
  const rows: string[] = ["Lap,Time,Corr Speed,Throttle Pos,pBrakeF,LatG,LongG,SteeringAngle,RPM,Gear"];
  let t = 0;
  for (let lap = 1; lap <= 3; lap++) {
    const lapBias = lap === 2 ? 4.5 : lap === 3 ? -2.0 : 0;
    for (let i = 0; i < 60; i++) {
      const phase = (i / 60) * Math.PI * 2;
      const spd = Math.max(78, Math.min(268, 172 + 78 * Math.sin(phase) + lapBias));
      const dSpd = Math.cos(phase);
      const thr = dSpd >= 0 ? Math.min(100, 35 + dSpd * 65) : 0;
      const brk = dSpd < -0.25 ? Math.min(105, -dSpd * 100) : 0;
      const latG = Math.sin(phase * 2) * 1.65;
      const longG = dSpd * 1.25;
      const steer = latG * 38;
      const gear = spd < 95 ? 2 : spd < 140 ? 3 : spd < 185 ? 4 : spd < 225 ? 5 : 6;
      const rpm = 4800 + (spd % 48) * 72;
      rows.push(
        `${lap},${t.toFixed(2)},${spd.toFixed(1)},${thr.toFixed(1)},${brk.toFixed(1)},${latG.toFixed(3)},${longG.toFixed(3)},${steer.toFixed(1)},${rpm.toFixed(0)},${gear}`,
      );
      t += 0.5;
    }
  }
  return rows.join("\n");
}
