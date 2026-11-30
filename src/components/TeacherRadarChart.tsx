import React, { useState, useMemo } from 'react';
import { TeachingLog, Teacher } from '../types';
import { Award, Users, Info, Sparkles, Filter, ChevronRight, BarChart2 } from 'lucide-react';

interface TeacherRadarChartProps {
  logs: TeachingLog[];
  teachers: Teacher[];
}

interface TeacherStat {
  teacherName: string;
  normalCount: number;
  substituteCount: number;
  totalCount: number;
  morningCount: number; // Periods 1-5
  afternoonCount: number; // Periods 6-8
  attendanceRate: number;
  subjectCount: number;
}

export const TeacherRadarChart: React.FC<TeacherRadarChartProps> = ({ logs, teachers }) => {
  const [viewMode, setViewMode] = useState<'comparison' | 'individual'>('comparison');
  const [selectedTeacherName, setSelectedTeacherName] = useState<string>('');
  const [showNormal, setShowNormal] = useState<boolean>(true);
  const [showSubstitute, setShowSubstitute] = useState<boolean>(true);
  const [hoveredPoint, setHoveredPoint] = useState<{
    label: string;
    normal: number;
    substitute: number;
    x: number;
    y: number;
  } | null>(null);

  // Aggregate stats per teacher from logs
  const teacherStatsMap = useMemo(() => {
    const stats: Record<string, TeacherStat> = {};

    // Initialize with all registered teachers so axes are comprehensive
    teachers.forEach((t) => {
      stats[t.name] = {
        teacherName: t.name,
        normalCount: 0,
        substituteCount: 0,
        totalCount: 0,
        morningCount: 0,
        afternoonCount: 0,
        attendanceRate: 100,
        subjectCount: 0,
      };
    });

    const subjectSets: Record<string, Set<string>> = {};
    const totalStudentsMap: Record<string, number> = {};
    const presentStudentsMap: Record<string, number> = {};

    logs.forEach((log) => {
      const name = log.teacherName || 'ไม่ระบุ';
      if (!stats[name]) {
        stats[name] = {
          teacherName: name,
          normalCount: 0,
          substituteCount: 0,
          totalCount: 0,
          morningCount: 0,
          afternoonCount: 0,
          attendanceRate: 100,
          subjectCount: 0,
        };
      }

      if (!subjectSets[name]) subjectSets[name] = new Set();
      subjectSets[name].add(log.subject);

      totalStudentsMap[name] = (totalStudentsMap[name] || 0) + log.totalStudents;
      presentStudentsMap[name] = (presentStudentsMap[name] || 0) + log.presentStudents;

      if (log.teachingType === 'substitute') {
        stats[name].substituteCount += 1;
      } else {
        stats[name].normalCount += 1;
      }
      stats[name].totalCount += 1;

      if (log.periodId <= 5) {
        stats[name].morningCount += 1;
      } else {
        stats[name].afternoonCount += 1;
      }
    });

    // Finalize rates and subject counts
    Object.keys(stats).forEach((name) => {
      stats[name].subjectCount = subjectSets[name]?.size || 0;
      const total = totalStudentsMap[name] || 0;
      const present = presentStudentsMap[name] || 0;
      stats[name].attendanceRate = total > 0 ? Math.round((present / total) * 100) : 100;
    });

    return stats;
  }, [logs, teachers]);

  // List of teachers for comparison
  const sortedTeacherStats = useMemo(() => {
    const list = Object.values(teacherStatsMap);
    // Sort teachers with activity first, then alphabetical
    return list.sort((a, b) => {
      if (b.totalCount !== a.totalCount) return b.totalCount - a.totalCount;
      return a.teacherName.localeCompare(b.teacherName, 'th');
    });
  }, [teacherStatsMap]);

  // Set default selected teacher if none selected
  React.useEffect(() => {
    if (!selectedTeacherName && sortedTeacherStats.length > 0) {
      setSelectedTeacherName(sortedTeacherStats[0].teacherName);
    }
  }, [sortedTeacherStats, selectedTeacherName]);

  // Summary aggregates
  const totalNormalAll = logs.filter((l) => l.teachingType === 'normal').length;
  const totalSubAll = logs.filter((l) => l.teachingType === 'substitute').length;
  const totalTeaching = logs.length;
  const subPercent = totalTeaching > 0 ? Math.round((totalSubAll / totalTeaching) * 100) : 0;

  // Radar geometry configuration
  const size = 380;
  const center = size / 2;
  const radius = center - 55;

  // 1. COMPARISON RADAR (Axes = Teachers)
  // Display active teachers or top 8 teachers so the radar remains readable on mobile
  const comparisonTeachers = useMemo(() => {
    const active = sortedTeacherStats.filter((t) => t.totalCount > 0);
    if (active.length >= 3) {
      return active.slice(0, 8);
    }
    // If few active, show top 6 registered teachers
    return sortedTeacherStats.slice(0, 6);
  }, [sortedTeacherStats]);

  const maxComparisonVal = useMemo(() => {
    let max = 1;
    comparisonTeachers.forEach((t) => {
      if (t.normalCount > max) max = t.normalCount;
      if (t.substituteCount > max) max = t.substituteCount;
    });
    // Add headroom
    return Math.max(max, 4);
  }, [comparisonTeachers]);

  // Compute vertices for comparison mode
  const comparisonVertices = useMemo(() => {
    const count = comparisonTeachers.length;
    if (count < 3) return null;

    const angleStep = (2 * Math.PI) / count;

    const axes = comparisonTeachers.map((t, i) => {
      const angle = i * angleStep - Math.PI / 2;
      const x = center + radius * Math.cos(angle);
      const y = center + radius * Math.sin(angle);
      const labelX = center + (radius + 24) * Math.cos(angle);
      const labelY = center + (radius + 24) * Math.sin(angle);

      // Value coordinates
      const normalR = (t.normalCount / maxComparisonVal) * radius;
      const normalX = center + normalR * Math.cos(angle);
      const normalY = center + normalR * Math.sin(angle);

      const subR = (t.substituteCount / maxComparisonVal) * radius;
      const subX = center + subR * Math.cos(angle);
      const subY = center + subR * Math.sin(angle);

      return {
        teacher: t,
        angle,
        x,
        y,
        labelX,
        labelY,
        normalX,
        normalY,
        subX,
        subY,
        normalVal: t.normalCount,
        subVal: t.substituteCount,
      };
    });

    const normalPolygon = axes.map((a) => `${a.normalX},${a.normalY}`).join(' ');
    const subPolygon = axes.map((a) => `${a.subX},${a.subY}`).join(' ');

    return { axes, normalPolygon, subPolygon, angleStep };
  }, [comparisonTeachers, center, radius, maxComparisonVal]);

  // 2. INDIVIDUAL TEACHER RADAR (Axes = 6 Performance Metrics)
  const selectedTeacherStat = teacherStatsMap[selectedTeacherName] || sortedTeacherStats[0];

  const individualMetrics = useMemo(() => {
    if (!selectedTeacherStat) return [];
    // Max benchmarks for single teacher radar
    const maxNormal = Math.max(selectedTeacherStat.normalCount, 10);
    const maxSub = Math.max(selectedTeacherStat.substituteCount, 5);
    const maxMorning = Math.max(selectedTeacherStat.morningCount, 8);
    const maxAfternoon = Math.max(selectedTeacherStat.afternoonCount, 5);
    const maxSubjects = Math.max(selectedTeacherStat.subjectCount, 4);

    return [
      {
        key: 'normal',
        label: 'สอนปกติ',
        raw: selectedTeacherStat.normalCount,
        max: maxNormal,
        unit: 'คาบ',
      },
      {
        key: 'sub',
        label: 'สอนแทน',
        raw: selectedTeacherStat.substituteCount,
        max: maxSub,
        unit: 'คาบ',
      },
      {
        key: 'morning',
        label: 'คาบเช้า (1-5)',
        raw: selectedTeacherStat.morningCount,
        max: maxMorning,
        unit: 'คาบ',
      },
      {
        key: 'afternoon',
        label: 'คาบบ่าย (6-8)',
        raw: selectedTeacherStat.afternoonCount,
        max: maxAfternoon,
        unit: 'คาบ',
      },
      {
        key: 'attendance',
        label: 'มาเรียน (%)',
        raw: selectedTeacherStat.attendanceRate,
        max: 100,
        unit: '%',
      },
      {
        key: 'subjects',
        label: 'กลุ่มวิชา',
        raw: selectedTeacherStat.subjectCount,
        max: maxSubjects,
        unit: 'วิชา',
      },
    ];
  }, [selectedTeacherStat]);

  const individualVertices = useMemo(() => {
    const count = individualMetrics.length;
    if (count < 3) return null;

    const angleStep = (2 * Math.PI) / count;
    const axes = individualMetrics.map((m, i) => {
      const angle = i * angleStep - Math.PI / 2;
      const x = center + radius * Math.cos(angle);
      const y = center + radius * Math.sin(angle);
      const labelX = center + (radius + 22) * Math.cos(angle);
      const labelY = center + (radius + 22) * Math.sin(angle);

      const ratio = Math.min(Math.max(m.raw / m.max, 0.05), 1);
      const pointR = ratio * radius;
      const pointX = center + pointR * Math.cos(angle);
      const pointY = center + pointR * Math.sin(angle);

      return {
        metric: m,
        angle,
        x,
        y,
        labelX,
        labelY,
        pointX,
        pointY,
      };
    });

    const polygon = axes.map((a) => `${a.pointX},${a.pointY}`).join(' ');
    return { axes, polygon };
  }, [individualMetrics, center, radius]);

  // Rings for radar grid (20%, 40%, 60%, 80%, 100%)
  const rings = [0.2, 0.4, 0.6, 0.8, 1.0];

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5 space-y-4">
      {/* Header and Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-1.5 bg-purple-100 text-purple-700 rounded-lg">
              <Sparkles className="w-4 h-4" />
            </span>
            <h3 className="font-bold text-slate-800 text-base">
              กราฟเรดาร์ชาร์ต: สรุปการสอนปกติและสอนแทน
            </h3>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            วิเคราะห์ภาระงานการสอนปกติและงานสอนแทนของครูผู้สอนในโรงเรียน
          </p>
        </div>

        {/* View Mode Toggle */}
        <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl text-xs font-semibold self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setViewMode('comparison')}
            className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
              viewMode === 'comparison'
                ? 'bg-white text-purple-700 shadow-sm font-bold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            เปรียบเทียบครูทุกคน
          </button>
          <button
            type="button"
            onClick={() => setViewMode('individual')}
            className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
              viewMode === 'individual'
                ? 'bg-white text-purple-700 shadow-sm font-bold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            เจาะลึกรายบุคคล
          </button>
        </div>
      </div>

      {/* Summary KPI Badges */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
        <div className="bg-purple-50/80 border border-purple-200/60 rounded-xl p-3 flex flex-col justify-between">
          <span className="text-purple-700 font-semibold flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-purple-600 inline-block" />
            สอนปกติรวม
          </span>
          <div className="mt-1 flex items-baseline gap-1">
            <span className="text-xl font-bold text-purple-900">{totalNormalAll}</span>
            <span className="text-[11px] text-purple-600">คาบ</span>
          </div>
        </div>

        <div className="bg-amber-50/80 border border-amber-200/60 rounded-xl p-3 flex flex-col justify-between">
          <span className="text-amber-700 font-semibold flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block" />
            สอนแทนรวม
          </span>
          <div className="mt-1 flex items-baseline gap-1">
            <span className="text-xl font-bold text-amber-900">{totalSubAll}</span>
            <span className="text-[11px] text-amber-600">คาบ</span>
          </div>
        </div>

        <div className="bg-slate-50 border border-slate-200/70 rounded-xl p-3 flex flex-col justify-between">
          <span className="text-slate-600 font-semibold">คาบสอนทั้งหมด</span>
          <div className="mt-1 flex items-baseline gap-1">
            <span className="text-xl font-bold text-slate-800">{totalTeaching}</span>
            <span className="text-[11px] text-slate-500">คาบ</span>
          </div>
        </div>

        <div className="bg-emerald-50/80 border border-emerald-200/60 rounded-xl p-3 flex flex-col justify-between">
          <span className="text-emerald-700 font-semibold">สัดส่วนสอนแทน</span>
          <div className="mt-1 flex items-baseline gap-1">
            <span className="text-xl font-bold text-emerald-800">{subPercent}%</span>
            <span className="text-[11px] text-emerald-600">ของคาบสอน</span>
          </div>
        </div>
      </div>

      {/* Interactive Controls & Filters */}
      {viewMode === 'individual' ? (
        <div className="flex items-center gap-2 p-2.5 bg-slate-50 rounded-xl border border-slate-200/60 text-xs">
          <span className="font-semibold text-slate-600 flex items-center gap-1">
            <Users className="w-3.5 h-3.5 text-blue-600" /> เลือกครูผู้สอน:
          </span>
          <select
            value={selectedTeacherName}
            onChange={(e) => setSelectedTeacherName(e.target.value)}
            className="flex-1 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 font-semibold text-slate-800 text-xs focus:ring-2 focus:ring-purple-500 outline-none"
          >
            {sortedTeacherStats.map((t) => (
              <option key={t.teacherName} value={t.teacherName}>
                {t.teacherName} (สอนปกติ: {t.normalCount} | สอนแทน: {t.substituteCount})
              </option>
            ))}
          </select>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 bg-slate-50 rounded-xl border border-slate-200/60 text-xs">
          <span className="text-slate-600 font-medium text-[11px]">
            คลิกเพื่อเปิด/ปิดชุดข้อมูลบนกราฟเรดาร์:
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setShowNormal(!showNormal)}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                showNormal
                  ? 'bg-purple-600 text-white shadow-xs'
                  : 'bg-slate-200 text-slate-500 opacity-60'
              }`}
            >
              <span className="w-2.5 h-2.5 rounded-full bg-white border border-purple-600 inline-block" />
              สอนปกติ (ม่วง)
            </button>
            <button
              type="button"
              onClick={() => setShowSubstitute(!showSubstitute)}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                showSubstitute
                  ? 'bg-amber-500 text-white shadow-xs'
                  : 'bg-slate-200 text-slate-500 opacity-60'
              }`}
            >
              <span className="w-2.5 h-2.5 rounded-full bg-white border border-amber-500 inline-block" />
              สอนแทน (ส้ม)
            </button>
          </div>
        </div>
      )}

      {/* Radar SVG Container */}
      <div className="relative flex flex-col items-center justify-center p-3 bg-gradient-to-b from-slate-50/50 to-white rounded-2xl border border-slate-100 min-h-[380px]">
        {viewMode === 'comparison' && comparisonVertices ? (
          <div className="w-full flex flex-col items-center">
            <svg
              viewBox={`0 0 ${size} ${size}`}
              className="w-full max-w-[380px] h-auto overflow-visible select-none"
            >
              <defs>
                {/* Purple gradient for normal teaching */}
                <linearGradient id="purpleGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#8b5cf6" stopOpacity="0.45" />
                  <stop offset="100%" stopColor="#6366f1" stopOpacity="0.25" />
                </linearGradient>
                {/* Amber gradient for substitute teaching */}
                <linearGradient id="amberGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.55" />
                  <stop offset="100%" stopColor="#fbbf24" stopOpacity="0.30" />
                </linearGradient>
              </defs>

              {/* Concentric Polygonal Radar Grid Lines */}
              {rings.map((r, ringIdx) => {
                const ringRadius = radius * r;
                const points = comparisonVertices.axes
                  .map((a) => {
                    const x = center + ringRadius * Math.cos(a.angle);
                    const y = center + ringRadius * Math.sin(a.angle);
                    return `${x},${y}`;
                  })
                  .join(' ');

                return (
                  <polygon
                    key={ringIdx}
                    points={points}
                    fill="none"
                    stroke={ringIdx === rings.length - 1 ? '#cbd5e1' : '#e2e8f0'}
                    strokeWidth={ringIdx === rings.length - 1 ? '1.5' : '1'}
                    strokeDasharray={ringIdx === rings.length - 1 ? 'none' : '2,2'}
                  />
                );
              })}

              {/* Axis Spokes from center to edge */}
              {comparisonVertices.axes.map((a, i) => (
                <line
                  key={i}
                  x1={center}
                  y1={center}
                  x2={a.x}
                  y2={a.y}
                  stroke="#cbd5e1"
                  strokeWidth="1"
                />
              ))}

              {/* NORMAL TEACHING POLYGON */}
              {showNormal && (
                <polygon
                  points={comparisonVertices.normalPolygon}
                  fill="url(#purpleGrad)"
                  stroke="#7c3aed"
                  strokeWidth="2.5"
                  className="transition-all duration-300"
                />
              )}

              {/* SUBSTITUTE TEACHING POLYGON */}
              {showSubstitute && (
                <polygon
                  points={comparisonVertices.subPolygon}
                  fill="url(#amberGrad)"
                  stroke="#d97706"
                  strokeWidth="2.5"
                  className="transition-all duration-300"
                />
              )}

              {/* Data points & hover triggers for Normal Teaching */}
              {showNormal &&
                comparisonVertices.axes.map((a, i) => (
                  <circle
                    key={`n-${i}`}
                    cx={a.normalX}
                    cy={a.normalY}
                    r={hoveredPoint?.label === a.teacher.teacherName ? 6 : 4}
                    fill="#7c3aed"
                    stroke="#ffffff"
                    strokeWidth="2"
                    className="cursor-pointer transition-all duration-150 hover:scale-125"
                    onMouseEnter={() =>
                      setHoveredPoint({
                        label: a.teacher.teacherName,
                        normal: a.normalVal,
                        substitute: a.subVal,
                        x: a.normalX,
                        y: a.normalY,
                      })
                    }
                    onMouseLeave={() => setHoveredPoint(null)}
                  />
                ))}

              {/* Data points & hover triggers for Substitute Teaching */}
              {showSubstitute &&
                comparisonVertices.axes.map((a, i) => (
                  <circle
                    key={`s-${i}`}
                    cx={a.subX}
                    cy={a.subY}
                    r={hoveredPoint?.label === a.teacher.teacherName ? 6 : 4}
                    fill="#f59e0b"
                    stroke="#ffffff"
                    strokeWidth="2"
                    className="cursor-pointer transition-all duration-150 hover:scale-125"
                    onMouseEnter={() =>
                      setHoveredPoint({
                        label: a.teacher.teacherName,
                        normal: a.normalVal,
                        substitute: a.subVal,
                        x: a.subX,
                        y: a.subY,
                      })
                    }
                    onMouseLeave={() => setHoveredPoint(null)}
                  />
                ))}

              {/* Teacher Name Labels around Radar Perimeter */}
              {comparisonVertices.axes.map((a, i) => {
                // Shorten name if long for radar label
                const shortName = a.teacher.teacherName.replace(/นาย|นางสาว|นาง/g, '').trim();
                const isHovered = hoveredPoint?.label === a.teacher.teacherName;

                return (
                  <g key={`lbl-${i}`}>
                    <text
                      x={a.labelX}
                      y={a.labelY}
                      textAnchor="middle"
                      dominantBaseline="central"
                      className={`text-[10px] sm:text-[11px] font-semibold transition cursor-pointer ${
                        isHovered ? 'fill-purple-700 font-bold' : 'fill-slate-700'
                      }`}
                      onClick={() => {
                        setSelectedTeacherName(a.teacher.teacherName);
                        setViewMode('individual');
                      }}
                    >
                      {shortName}
                    </text>
                  </g>
                );
              })}
            </svg>

            {/* Hover Tooltip Overlay */}
            {hoveredPoint && (
              <div className="absolute bottom-2 bg-slate-900/90 backdrop-blur-xs text-white text-xs px-3 py-1.5 rounded-xl shadow-lg flex items-center gap-3 animate-fade-in pointer-events-none">
                <span className="font-bold">{hoveredPoint.label}:</span>
                <span className="text-purple-300 font-semibold">
                  สอนปกติ {hoveredPoint.normal} คาบ
                </span>
                <span className="text-amber-300 font-semibold">
                  สอนแทน {hoveredPoint.substitute} คาบ
                </span>
              </div>
            )}
          </div>
        ) : viewMode === 'individual' && individualVertices ? (
          <div className="w-full flex flex-col items-center">
            <svg
              viewBox={`0 0 ${size} ${size}`}
              className="w-full max-w-[380px] h-auto overflow-visible select-none"
            >
              <defs>
                <linearGradient id="indGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#8b5cf6" stopOpacity="0.45" />
                  <stop offset="100%" stopColor="#3b82f6" stopOpacity="0.30" />
                </linearGradient>
              </defs>

              {/* Concentric Polygonal Radar Grid Lines */}
              {rings.map((r, ringIdx) => {
                const ringRadius = radius * r;
                const points = individualVertices.axes
                  .map((a) => {
                    const x = center + ringRadius * Math.cos(a.angle);
                    const y = center + ringRadius * Math.sin(a.angle);
                    return `${x},${y}`;
                  })
                  .join(' ');

                return (
                  <polygon
                    key={ringIdx}
                    points={points}
                    fill="none"
                    stroke={ringIdx === rings.length - 1 ? '#cbd5e1' : '#e2e8f0'}
                    strokeWidth="1"
                    strokeDasharray={ringIdx === rings.length - 1 ? 'none' : '2,2'}
                  />
                );
              })}

              {/* Axis Spokes */}
              {individualVertices.axes.map((a, i) => (
                <line
                  key={i}
                  x1={center}
                  y1={center}
                  x2={a.x}
                  y2={a.y}
                  stroke="#cbd5e1"
                  strokeWidth="1"
                />
              ))}

              {/* Profile Polygon */}
              <polygon
                points={individualVertices.polygon}
                fill="url(#indGrad)"
                stroke="#6366f1"
                strokeWidth="2.5"
              />

              {/* Data points */}
              {individualVertices.axes.map((a, i) => (
                <circle
                  key={i}
                  cx={a.pointX}
                  cy={a.pointY}
                  r="4.5"
                  fill="#4f46e5"
                  stroke="#ffffff"
                  strokeWidth="2"
                />
              ))}

              {/* Axis Metric Labels */}
              {individualVertices.axes.map((a, i) => (
                <text
                  key={i}
                  x={a.labelX}
                  y={a.labelY}
                  textAnchor="middle"
                  dominantBaseline="central"
                  className="text-[10px] sm:text-[11px] font-bold fill-slate-700"
                >
                  {a.metric.label} ({a.metric.raw} {a.metric.unit})
                </text>
              ))}
            </svg>

            <div className="mt-2 text-center text-xs">
              <span className="font-bold text-slate-800 text-sm">{selectedTeacherStat?.teacherName}</span>
              <span className="text-slate-500 block text-[11px]">
                รวมสอนทั้งหมด: {selectedTeacherStat?.totalCount} คาบ (ปกติ: {selectedTeacherStat?.normalCount} | แทน: {selectedTeacherStat?.substituteCount})
              </span>
            </div>
          </div>
        ) : (
          <div className="py-12 text-center text-slate-400 text-xs">
            ยังไม่มีข้อมูลคาบสอนเพียงพอสำหรับสร้างกราฟเรดาร์
          </div>
        )}
      </div>

      {/* Teachers Detail Table Under Radar */}
      <div className="pt-2">
        <div className="flex items-center justify-between pb-2 text-xs font-bold text-slate-700">
          <span>ตารางสรุปภาระการสอนปกติและสอนแทนรายบุคคล</span>
          <span className="text-slate-500 font-normal text-[11px]">
            {sortedTeacherStats.filter((t) => t.totalCount > 0).length} ท่านที่มีข้อมูล
          </span>
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded-xl">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
              <tr>
                <th className="px-3 py-2.5">ครูผู้สอน</th>
                <th className="px-3 py-2.5 text-center text-purple-700">สอนปกติ</th>
                <th className="px-3 py-2.5 text-center text-amber-700">สอนแทน</th>
                <th className="px-3 py-2.5 text-center">รวมคาบ</th>
                <th className="px-3 py-2.5 text-center">สัดส่วนสอนแทน</th>
                <th className="px-3 py-2.5 text-center">ดำเนินการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sortedTeacherStats.slice(0, 8).map((t) => {
                const subRatio = t.totalCount > 0 ? Math.round((t.substituteCount / t.totalCount) * 100) : 0;
                return (
                  <tr
                    key={t.teacherName}
                    className={`hover:bg-purple-50/40 transition ${
                      selectedTeacherName === t.teacherName ? 'bg-purple-50/70 font-semibold' : ''
                    }`}
                  >
                    <td className="px-3 py-2 font-medium text-slate-800 flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
                      {t.teacherName}
                    </td>
                    <td className="px-3 py-2 text-center font-bold text-purple-700">
                      {t.normalCount} คาบ
                    </td>
                    <td className="px-3 py-2 text-center font-bold text-amber-600">
                      {t.substituteCount} คาบ
                    </td>
                    <td className="px-3 py-2 text-center font-bold text-slate-800">
                      {t.totalCount} คาบ
                    </td>
                    <td className="px-3 py-2 text-center">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          subRatio > 30
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {subRatio}%
                      </span>
                    </td>
                    <td className="px-3 py-2 text-center">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedTeacherName(t.teacherName);
                          setViewMode('individual');
                        }}
                        className="text-[11px] font-semibold text-blue-600 hover:text-blue-800 cursor-pointer flex items-center justify-center gap-0.5 mx-auto"
                      >
                        <span>ดูเรดาร์</span>
                        <ChevronRight className="w-3 h-3" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
