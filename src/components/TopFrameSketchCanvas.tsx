import React, { useRef, useState } from 'react';
import {
  Pencil,
  MousePointer2,
  PlusCircle,
  GitCommitHorizontal,
  Scissors,
  Footprints,
  Trash2,
  Undo2,
  Sparkles,
  Box,
} from 'lucide-react';
import {
  SketchCrossMember,
  SketchCutoutItem,
  SketchPlatformInputs,
  SketchPlatformResults,
  SketchPoint2D,
} from '../types';
import {
  getSketchPresetShape,
  simplifyRoughSketchPoints,
} from '../utils/sketchFrameCalculations';

export type SketchDrawTool =
  | 'edit_move'
  | 'freehand_rough'
  | 'poly_click'
  | 'add_cross_beam'
  | 'add_cutout'
  | 'toggle_leg'
  | 'set_stair_edge'
  | 'move_equipment';

interface TopFrameSketchCanvasProps {
  inputs: SketchPlatformInputs;
  results: SketchPlatformResults;
  onChange: (updater: (prev: SketchPlatformInputs) => SketchPlatformInputs) => void;
  onGenerate3D: () => void;
}

const WORLD_W = 10; // meters
const WORLD_H = 7; // meters
const SVG_W = 720;
const SVG_H = 504;

function toSvgX(xm: number) {
  return (xm / WORLD_W) * SVG_W;
}
function toSvgZ(zm: number) {
  return (zm / WORLD_H) * SVG_H;
}

export const TopFrameSketchCanvas: React.FC<TopFrameSketchCanvasProps> = ({
  inputs,
  results,
  onChange,
  onGenerate3D,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [tool, setTool] = useState<SketchDrawTool>('freehand_rough');
  const [snapMeters, setSnapMeters] = useState<number>(0.25);
  const [orthoSnap, setOrthoSnap] = useState<boolean>(true);

  // In-progress drawing states
  const [freehandTrace, setFreehandTrace] = useState<{ x: number; z: number }[]>([]);
  const [isDrawingFreehand, setIsDrawingFreehand] = useState(false);
  const [draftPolyPoints, setDraftPolyPoints] = useState<SketchPoint2D[]>([]);
  const [crossBeamStart, setCrossBeamStart] = useState<{ x: number; z: number } | null>(null);
  const [dragVertexIdx, setDragVertexIdx] = useState<number | null>(null);
  const [hoverPos, setHoverPos] = useState<{ x: number; z: number } | null>(null);

  const clientToWorld = (clientX: number, clientY: number, applySnap = true) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, z: 0 };
    const rect = svg.getBoundingClientRect();
    const rawX = Math.max(0.25, Math.min(WORLD_W - 0.25, ((clientX - rect.left) / rect.width) * WORLD_W));
    const rawZ = Math.max(0.25, Math.min(WORLD_H - 0.25, ((clientY - rect.top) / rect.height) * WORLD_H));
    if (!applySnap || snapMeters <= 0) {
      return { x: Number(rawX.toFixed(2)), z: Number(rawZ.toFixed(2)) };
    }
    return {
      x: Number((Math.round(rawX / snapMeters) * snapMeters).toFixed(2)),
      z: Number((Math.round(rawZ / snapMeters) * snapMeters).toFixed(2)),
    };
  };

  const snapToFrameNodeOrGrid = (pt: { x: number; z: number }) => {
    // Check vertices first
    for (const v of inputs.perimeterPoints) {
      if (Math.hypot(v.x - pt.x, v.z - pt.z) < 0.35) {
        return { x: v.x, z: v.z };
      }
    }
    // Check projections onto perimeter edges
    const pts = inputs.perimeterPoints;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const lenSq = dx * dx + dz * dz;
      if (lenSq < 1e-6) continue;
      const t = Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.z - a.z) * dz) / lenSq));
      const px = a.x + t * dx;
      const pz = a.z + t * dz;
      if (Math.hypot(px - pt.x, pz - pt.z) < 0.3) {
        return {
          x: Number((Math.round(px / 0.25) * 0.25).toFixed(2)),
          z: Number((Math.round(pz / 0.25) * 0.25).toFixed(2)),
        };
      }
    }
    return pt;
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const worldRaw = clientToWorld(e.clientX, e.clientY, false);
    const worldSnap = clientToWorld(e.clientX, e.clientY, true);

    if (tool === 'freehand_rough') {
      setIsDrawingFreehand(true);
      setFreehandTrace([worldRaw]);
      (e.target as Element).setPointerCapture?.(e.pointerId);
      return;
    }

    if (tool === 'poly_click') {
      if (
        draftPolyPoints.length >= 3 &&
        Math.hypot(worldSnap.x - draftPolyPoints[0].x, worldSnap.z - draftPolyPoints[0].z) < 0.45
      ) {
        // Close polygon and commit!
        const finalized = [...draftPolyPoints];
        setDraftPolyPoints([]);
        onChange((prev) => ({
          ...prev,
          perimeterPoints: finalized,
          crossMembers: [],
          stairEdgeIndex: 0,
        }));
        setTool('edit_move');
        return;
      }
      let nextPt = worldSnap;
      if (orthoSnap && draftPolyPoints.length > 0) {
        const last = draftPolyPoints[draftPolyPoints.length - 1];
        if (Math.abs(nextPt.x - last.x) < 0.3) nextPt = { ...nextPt, x: last.x };
        else if (Math.abs(nextPt.z - last.z) < 0.3) nextPt = { ...nextPt, z: last.z };
      }
      setDraftPolyPoints((prev) => [
        ...prev,
        { id: `dp-${Date.now()}-${prev.length}`, x: nextPt.x, z: nextPt.z, hasLeg: true },
      ]);
      return;
    }

    if (tool === 'edit_move') {
      const hitIdx = inputs.perimeterPoints.findIndex(
        (p) => Math.hypot(p.x - worldRaw.x, p.z - worldRaw.z) < 0.42
      );
      if (hitIdx >= 0) {
        setDragVertexIdx(hitIdx);
        (e.target as Element).setPointerCapture?.(e.pointerId);
      }
      return;
    }

    if (tool === 'add_cross_beam') {
      const snapped = snapToFrameNodeOrGrid(worldSnap);
      if (!crossBeamStart) {
        setCrossBeamStart(snapped);
      } else {
        if (Math.hypot(snapped.x - crossBeamStart.x, snapped.z - crossBeamStart.z) >= 0.35) {
          const newCm: SketchCrossMember = {
            id: `cm-${Date.now()}`,
            x1: crossBeamStart.x,
            z1: crossBeamStart.z,
            x2: snapped.x,
            z2: snapped.z,
            label: `Cross Beam X${inputs.crossMembers.length + 1}`,
          };
          onChange((prev) => ({
            ...prev,
            crossMembers: [...prev.crossMembers, newCm],
          }));
        }
        setCrossBeamStart(null);
      }
      return;
    }

    if (tool === 'add_cutout') {
      const newCut: SketchCutoutItem = {
        id: `scut-${Date.now()}`,
        label: `Cutout #${inputs.cutouts.length + 1}`,
        shape: 'circular',
        cx: worldSnap.x,
        cz: worldSnap.z,
        widthX: 1.0,
        depthZ: 1.0,
        diameter: 1.1,
        includeGuardrails: true,
        equipmentHeightMeters: 2.5,
      };
      onChange((prev) => ({
        ...prev,
        cutouts: [...prev.cutouts, newCut],
      }));
      return;
    }

    if (tool === 'toggle_leg') {
      const hitIdx = inputs.perimeterPoints.findIndex(
        (p) => Math.hypot(p.x - worldRaw.x, p.z - worldRaw.z) < 0.45
      );
      if (hitIdx >= 0) {
        onChange((prev) => ({
          ...prev,
          perimeterPoints: prev.perimeterPoints.map((pt, i) =>
            i === hitIdx ? { ...pt, hasLeg: pt.hasLeg === false } : pt
          ),
        }));
      }
      return;
    }

    if (tool === 'set_stair_edge') {
      const pts = inputs.perimeterPoints;
      let bestEdge = -1;
      let bestDist = 0.55;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const lenSq = dx * dx + dz * dz;
        if (lenSq < 1e-6) continue;
        const t = Math.max(0, Math.min(1, ((worldRaw.x - a.x) * dx + (worldRaw.z - a.z) * dz) / lenSq));
        const d = Math.hypot(worldRaw.x - (a.x + t * dx), worldRaw.z - (a.z + t * dz));
        if (d < bestDist) {
          bestDist = d;
          bestEdge = i;
        }
      }
      if (bestEdge >= 0) {
        onChange((prev) => ({ ...prev, stairEdgeIndex: bestEdge }));
      }
      return;
    }

    if (tool === 'move_equipment') {
      onChange((prev) => ({
        ...prev,
        equipmentLoadPosition: worldSnap,
      }));
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const worldRaw = clientToWorld(e.clientX, e.clientY, false);
    const worldSnap = clientToWorld(e.clientX, e.clientY, true);
    setHoverPos(worldSnap);

    if (isDrawingFreehand && tool === 'freehand_rough') {
      setFreehandTrace((prev) => {
        const last = prev[prev.length - 1];
        if (!last || Math.hypot(worldRaw.x - last.x, worldRaw.z - last.z) >= 0.08) {
          return [...prev, worldRaw];
        }
        return prev;
      });
      return;
    }

    if (dragVertexIdx !== null && tool === 'edit_move') {
      onChange((prev) => ({
        ...prev,
        perimeterPoints: prev.perimeterPoints.map((pt, i) =>
          i === dragVertexIdx ? { ...pt, x: worldSnap.x, z: worldSnap.z } : pt
        ),
      }));
    }
  };

  const handlePointerUp = () => {
    if (isDrawingFreehand) {
      setIsDrawingFreehand(false);
      const simplified = simplifyRoughSketchPoints(freehandTrace, 0.26, snapMeters || 0.25, orthoSnap);
      setFreehandTrace([]);
      if (simplified.length >= 3) {
        onChange((prev) => ({
          ...prev,
          perimeterPoints: simplified,
          crossMembers: [],
          stairEdgeIndex: 0,
        }));
      }
    }
    if (dragVertexIdx !== null) {
      setDragVertexIdx(null);
    }
  };

  const applyPreset = (preset: 'l_shape' | 'u_shape' | 't_shape' | 'chamfer' | 'rectangle') => {
    const shape = getSketchPresetShape(preset);
    setDraftPolyPoints([]);
    setCrossBeamStart(null);
    onChange((prev) => ({
      ...prev,
      perimeterPoints: shape.points,
      crossMembers: shape.crossMembers,
      stairEdgeIndex: 0,
    }));
  };

  const pts = inputs.perimeterPoints;
  const polyString = pts.map((p) => `${toSvgX(p.x)},${toSvgZ(p.z)}`).join(' ');

  // Compute outward stair indicator arrow on active stair edge
  const stairEdge =
    pts.length >= 3
      ? (() => {
          const i = Math.max(0, Math.min(pts.length - 1, inputs.stairEdgeIndex || 0));
          const a = pts[i];
          const b = pts[(i + 1) % pts.length];
          const midX = (a.x + b.x) / 2;
          const midZ = (a.z + b.z) / 2;
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const len = Math.hypot(dx, dz) || 1;
          // Compute signed area orientation so normal always points outward
          let signed = 0;
          for (let k = 0; k < pts.length; k++) {
            const p1 = pts[k];
            const p2 = pts[(k + 1) % pts.length];
            signed += p1.x * p2.z - p2.x * p1.z;
          }
          const sign = signed >= 0 ? 1 : -1;
          // Outward unit normal in SVG (y down)
          const nx = (dz / len) * sign;
          const nz = (-dx / len) * sign;
          return { midX, midZ, nx, nz, edgeNum: i + 1 };
        })()
      : null;

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs space-y-3.5">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            1. Draw Rough Top Frame Footprint (2D Plan Grid · 10m × 7m)
          </h2>
          <p className="text-[11px] text-slate-500">
            Sketch a rough freehand loop, click corner points, or pick a base shape, add internal beams/cutouts, then generate the full 3D model
          </p>
        </div>

        <button
          type="button"
          onClick={onGenerate3D}
          disabled={pts.length < 3}
          className="px-4 py-2 text-xs font-bold text-white bg-syspal-red hover:bg-syspal-red-hover rounded-xl shadow-sm inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
        >
          <Box className="w-4 h-4" />
          <span>{inputs.hasGenerated3D ? 'Regenerate 3D Preview & Recalculate' : 'Generate Full 3D Preview & Run Calcs'}</span>
        </button>
      </div>

      {/* Tool Palette + Preset Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200">
          {([
            { id: 'freehand_rough', label: 'Freehand Sketch', icon: Pencil },
            { id: 'poly_click', label: 'Click Corners', icon: PlusCircle },
            { id: 'edit_move', label: 'Drag Vertices', icon: MousePointer2 },
            { id: 'add_cross_beam', label: 'Add Cross Beam', icon: GitCommitHorizontal },
            { id: 'add_cutout', label: 'Place Cutout', icon: Scissors },
            { id: 'set_stair_edge', label: 'Stair Edge', icon: Footprints },
            { id: 'toggle_leg', label: 'Toggle Leg', icon: Sparkles },
          ] as { id: SketchDrawTool; label: string; icon: React.ComponentType<{ className?: string }> }[]).map((t) => {
            const Icon = t.icon;
            const active = tool === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTool(t.id);
                  setCrossBeamStart(null);
                  if (t.id !== 'poly_click') setDraftPolyPoints([]);
                }}
                className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-lg inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-syspal-charcoal text-white shadow-xs'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 bg-slate-50 border border-slate-200 px-2 py-1 rounded-lg cursor-pointer">
            <input
              type="checkbox"
              checked={orthoSnap}
              onChange={(e) => setOrthoSnap(e.target.checked)}
              className="w-3.5 h-3.5 rounded text-syspal-red"
            />
            <span>Ortho 90° Snap</span>
          </label>
          <select
            value={snapMeters}
            onChange={(e) => setSnapMeters(parseFloat(e.target.value))}
            className="px-2 py-1 text-[11px] font-mono font-semibold bg-slate-50 border border-slate-200 rounded-lg"
            title="Grid snap increment"
          >
            <option value={0.25}>Grid: 0.25m</option>
            <option value={0.5}>Grid: 0.50m</option>
            <option value={0}>Free Snap</option>
          </select>
        </div>
      </div>

      {/* Quick Presets & Draft Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-semibold text-slate-500">Quick Shapes:</span>
          {[
            { id: 'l_shape', label: 'L-Shape' },
            { id: 'u_shape', label: 'U-Shape' },
            { id: 't_shape', label: 'T-Shape' },
            { id: 'chamfer', label: 'Chamfered' },
            { id: 'rectangle', label: 'Rectangle' },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyPreset(p.id as 'l_shape' | 'u_shape' | 't_shape' | 'chamfer' | 'rectangle')}
              className="px-2 py-1 font-semibold bg-slate-50 hover:bg-syspal-tint hover:text-syspal-red text-slate-700 border border-slate-200 rounded-md transition-colors cursor-pointer"
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          {draftPolyPoints.length >= 3 && (
            <button
              type="button"
              onClick={() => {
                const fin = [...draftPolyPoints];
                setDraftPolyPoints([]);
                onChange((prev) => ({ ...prev, perimeterPoints: fin, crossMembers: [], stairEdgeIndex: 0 }));
                setTool('edit_move');
              }}
              className="px-2.5 py-1 font-bold bg-emerald-600 text-white rounded-md cursor-pointer"
            >
              Close &amp; Apply Drawn Shape ({draftPolyPoints.length} pts)
            </button>
          )}
          {inputs.crossMembers.length > 0 && (
            <button
              type="button"
              onClick={() =>
                onChange((prev) => ({
                  ...prev,
                  crossMembers: prev.crossMembers.slice(0, -1),
                }))
              }
              className="px-2 py-1 font-semibold bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 rounded-md inline-flex items-center gap-1 cursor-pointer"
            >
              <Undo2 className="w-3 h-3" />
              <span>Undo Cross Beam</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setDraftPolyPoints([]);
              setCrossBeamStart(null);
              onChange((prev) => ({
                ...prev,
                perimeterPoints: [],
                crossMembers: [],
                cutouts: [],
              }));
              setTool('freehand_rough');
            }}
            className="px-2 py-1 font-semibold bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 rounded-md inline-flex items-center gap-1 cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
            <span>Clear Sketch</span>
          </button>
        </div>
      </div>

      {/* Interactive SVG Drafting Board */}
      <div className="relative border border-slate-300 rounded-xl overflow-hidden bg-slate-950 select-none">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          className="w-full h-auto block touch-none cursor-crosshair"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
        >
          {/* Minor 0.5m Grid & Major 1.0m Grid */}
          {Array.from({ length: WORLD_W * 2 + 1 }, (_, i) => i * 0.5).map((xm) => (
            <line
              key={`gx-${xm}`}
              x1={toSvgX(xm)}
              y1={0}
              x2={toSvgX(xm)}
              y2={SVG_H}
              stroke={xm % 1 === 0 ? 'rgba(148,163,184,0.22)' : 'rgba(148,163,184,0.08)'}
              strokeWidth={xm % 1 === 0 ? 1 : 0.7}
            />
          ))}
          {Array.from({ length: WORLD_H * 2 + 1 }, (_, i) => i * 0.5).map((zm) => (
            <line
              key={`gz-${zm}`}
              x1={0}
              y1={toSvgZ(zm)}
              x2={SVG_W}
              y2={toSvgZ(zm)}
              stroke={zm % 1 === 0 ? 'rgba(148,163,184,0.22)' : 'rgba(148,163,184,0.08)'}
              strokeWidth={zm % 1 === 0 ? 1 : 0.7}
            />
          ))}

          {/* Meter Ruler Labels */}
          {Array.from({ length: WORLD_W + 1 }, (_, i) => i).map((m) => (
            <text
              key={`rx-${m}`}
              x={toSvgX(m) + 4}
              y={14}
              fill="#64748b"
              fontSize="10"
              fontFamily="monospace"
            >
              {m}m
            </text>
          ))}
          {Array.from({ length: WORLD_H }, (_, i) => i + 1).map((m) => (
            <text
              key={`rz-${m}`}
              x={6}
              y={toSvgZ(m) - 4}
              fill="#64748b"
              fontSize="10"
              fontFamily="monospace"
            >
              {m}m
            </text>
          ))}

          {/* Active Frame Polygon Fill & Perimeter Beams */}
          {pts.length >= 3 && (
            <polygon
              points={polyString}
              fill="rgba(56, 189, 248, 0.14)"
              stroke="#38bdf8"
              strokeWidth={3.5}
              strokeLinejoin="round"
            />
          )}

          {/* Cutouts */}
          {inputs.cutouts.map((c) =>
            c.shape === 'circular' ? (
              <g key={c.id}>
                <circle
                  cx={toSvgX(c.cx)}
                  cy={toSvgZ(c.cz)}
                  r={(c.diameter / 2 / WORLD_W) * SVG_W}
                  fill="rgba(15, 23, 42, 0.9)"
                  stroke="#06b6d4"
                  strokeWidth={2.5}
                  strokeDasharray="5 3"
                />
                <text
                  x={toSvgX(c.cx)}
                  y={toSvgZ(c.cz) + 3}
                  textAnchor="middle"
                  fill="#67e8f9"
                  fontSize="10"
                  fontWeight="bold"
                >
                  {c.label}
                </text>
              </g>
            ) : (
              <g key={c.id}>
                <rect
                  x={toSvgX(c.cx - c.widthX / 2)}
                  y={toSvgZ(c.cz - c.depthZ / 2)}
                  width={(c.widthX / WORLD_W) * SVG_W}
                  height={(c.depthZ / WORLD_H) * SVG_H}
                  fill="rgba(15, 23, 42, 0.9)"
                  stroke="#06b6d4"
                  strokeWidth={2.5}
                  strokeDasharray="5 3"
                />
                <text
                  x={toSvgX(c.cx)}
                  y={toSvgZ(c.cz) + 3}
                  textAnchor="middle"
                  fill="#67e8f9"
                  fontSize="10"
                  fontWeight="bold"
                >
                  {c.label}
                </text>
              </g>
            )
          )}

          {/* Internal Cross Members */}
          {inputs.crossMembers.map((cm) => (
            <line
              key={cm.id}
              x1={toSvgX(cm.x1)}
              y1={toSvgZ(cm.z1)}
              x2={toSvgX(cm.x2)}
              y2={toSvgZ(cm.z2)}
              stroke="#f59e0b"
              strokeWidth={3}
              strokeDasharray="7 3"
            />
          ))}

          {/* Edge Span Dimension Labels */}
          {pts.length >= 3 &&
            pts.map((a, i) => {
              const b = pts[(i + 1) % pts.length];
              const len = Math.hypot(b.x - a.x, b.z - a.z);
              const mx = toSvgX((a.x + b.x) / 2);
              const mz = toSvgZ((a.z + b.z) / 2);
              const isStairEdge = i === inputs.stairEdgeIndex;
              return (
                <g key={`lbl-${i}`}>
                  <rect
                    x={mx - 24}
                    y={mz - 9}
                    width={48}
                    height={16}
                    rx={4}
                    fill={isStairEdge ? '#d4142a' : 'rgba(15,23,42,0.88)'}
                    stroke={isStairEdge ? '#fda4af' : '#334155'}
                    strokeWidth={1}
                  />
                  <text
                    x={mx}
                    y={mz + 3}
                    textAnchor="middle"
                    fill="#f8fafc"
                    fontSize="10"
                    fontFamily="monospace"
                    fontWeight="bold"
                  >
                    {len.toFixed(2)}m
                  </text>
                </g>
              );
            })}

          {/* Outward Stair Indicator */}
          {stairEdge && (
            <g>
              <line
                x1={toSvgX(stairEdge.midX)}
                y1={toSvgZ(stairEdge.midZ)}
                x2={toSvgX(stairEdge.midX + stairEdge.nx * 0.9)}
                y2={toSvgZ(stairEdge.midZ + stairEdge.nz * 0.9)}
                stroke="#f43f5e"
                strokeWidth={3.5}
              />
              <circle
                cx={toSvgX(stairEdge.midX + stairEdge.nx * 0.9)}
                cy={toSvgZ(stairEdge.midZ + stairEdge.nz * 0.9)}
                r={5}
                fill="#f43f5e"
              />
              <text
                x={toSvgX(stairEdge.midX + stairEdge.nx * 1.15)}
                y={toSvgZ(stairEdge.midZ + stairEdge.nz * 1.15) + 3}
                textAnchor="middle"
                fill="#fda4af"
                fontSize="10"
                fontWeight="bold"
              >
                STAIR (B{stairEdge.edgeNum})
              </text>
            </g>
          )}

          {/* Resolved Column Legs (Auto-intermediate + Corners) */}
          {results.columns.map((col) => (
            <rect
              key={col.id}
              x={toSvgX(col.x) - 6}
              y={toSvgZ(col.z) - 6}
              width={12}
              height={12}
              rx={2}
              fill={col.kind === 'corner' ? '#10b981' : '#f59e0b'}
              stroke="#0f172a"
              strokeWidth={1.5}
            />
          ))}

          {/* Interactive Draggable Corner Handles */}
          {pts.map((p, idx) => (
            <g key={p.id}>
              <circle
                cx={toSvgX(p.x)}
                cy={toSvgZ(p.z)}
                r={7}
                fill={p.hasLeg === false ? '#64748b' : '#ffffff'}
                stroke={dragVertexIdx === idx ? '#f43f5e' : '#0ea5e9'}
                strokeWidth={2.5}
              />
              <text
                x={toSvgX(p.x) + 10}
                y={toSvgZ(p.z) - 8}
                fill="#cbd5e1"
                fontSize="10"
                fontFamily="monospace"
                fontWeight="bold"
              >
                V{idx + 1}
              </text>
            </g>
          ))}

          {/* Equipment Load Point Marker */}
          {inputs.equipmentPointLoadKg > 0 && pts.length >= 3 && (
            <g>
              <circle
                cx={toSvgX(inputs.equipmentLoadPosition.x)}
                cy={toSvgZ(inputs.equipmentLoadPosition.z)}
                r={8}
                fill="#ef4444"
                stroke="#ffffff"
                strokeWidth={2}
              />
              <text
                x={toSvgX(inputs.equipmentLoadPosition.x)}
                y={toSvgZ(inputs.equipmentLoadPosition.z) - 12}
                textAnchor="middle"
                fill="#fca5a5"
                fontSize="10"
                fontFamily="monospace"
                fontWeight="bold"
              >
                {inputs.equipmentPointLoadKg} kg
              </text>
            </g>
          )}

          {/* Freehand Rough Trace Preview */}
          {freehandTrace.length > 1 && (
            <polyline
              points={freehandTrace.map((p) => `${toSvgX(p.x)},${toSvgZ(p.z)}`).join(' ')}
              fill="none"
              stroke="#f43f5e"
              strokeWidth={3}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Draft Polygon Click-by-Click Preview */}
          {draftPolyPoints.length > 0 && (
            <g>
              <polyline
                points={draftPolyPoints.map((p) => `${toSvgX(p.x)},${toSvgZ(p.z)}`).join(' ')}
                fill="none"
                stroke="#22d3ee"
                strokeWidth={2.5}
                strokeDasharray="6 3"
              />
              {hoverPos && (
                <line
                  x1={toSvgX(draftPolyPoints[draftPolyPoints.length - 1].x)}
                  y1={toSvgZ(draftPolyPoints[draftPolyPoints.length - 1].z)}
                  x2={toSvgX(hoverPos.x)}
                  y2={toSvgZ(hoverPos.z)}
                  stroke="#67e8f9"
                  strokeWidth={1.5}
                  strokeDasharray="4 4"
                />
              )}
              {draftPolyPoints.map((dp, i) => (
                <circle
                  key={dp.id}
                  cx={toSvgX(dp.x)}
                  cy={toSvgZ(dp.z)}
                  r={i === 0 ? 8 : 5}
                  fill={i === 0 ? '#10b981' : '#22d3ee'}
                />
              ))}
            </g>
          )}

          {/* Cross-Beam Start Preview */}
          {crossBeamStart && hoverPos && (
            <g>
              <circle cx={toSvgX(crossBeamStart.x)} cy={toSvgZ(crossBeamStart.z)} r={6} fill="#f59e0b" />
              <line
                x1={toSvgX(crossBeamStart.x)}
                y1={toSvgZ(crossBeamStart.z)}
                x2={toSvgX(hoverPos.x)}
                y2={toSvgZ(hoverPos.z)}
                stroke="#fbbf24"
                strokeWidth={2.5}
                strokeDasharray="5 3"
              />
            </g>
          )}
        </svg>

        {/* Bottom Canvas Info Bar */}
        <div className="bg-slate-900 border-t border-slate-800 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300 font-mono">
          <div>
            Bounds: {results.boundingLengthX.toFixed(2)}m × {results.boundingDepthZ.toFixed(2)}m · Net Area: {results.netWalkableAreaPerStoryM2.toFixed(2)} m² · Perimeter: {results.perimeterLengthMeters.toFixed(2)}m
          </div>
          <div className="text-slate-400">
            {hoverPos ? `Cursor: (${hoverPos.x.toFixed(2)}m, ${hoverPos.z.toFixed(2)}m)` : 'Draw or drag shape on grid'}
          </div>
        </div>
      </div>

      {/* Compact Legend */}
      <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-600 pt-0.5">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-1 bg-sky-400 inline-block" /> Perimeter Beam
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-1 bg-amber-500 inline-block" /> Cross Support
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 bg-emerald-500 rounded-xs inline-block" /> Corner Leg
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 bg-amber-500 rounded-xs inline-block" /> Auto Mid Leg
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 bg-rose-500 rounded-full inline-block" /> Stair Access Edge
        </span>
      </div>
    </div>
  );
};
