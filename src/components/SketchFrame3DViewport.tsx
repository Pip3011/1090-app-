import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  SketchPlatformInputs,
  SketchPlatformResults,
  SteelSection,
} from '../types';
import { STANDARD_SECTIONS } from '../data/steelSections';
import { resolveHollowBoxSection } from '../utils/platform3dCalculations';
import { getWeldMapColorHex, createWeldSymbolTagCanvas } from '../utils/weldMappingHelpers';
import { Eye, EyeOff, Flame, RotateCcw, MapPin, Crosshair, Tag } from 'lucide-react';

interface SketchFrame3DViewportProps {
  inputs: SketchPlatformInputs;
  results: SketchPlatformResults;
  customSections: SteelSection[];
  selectedWeldId?: string | null;
  isPlacingWeld?: boolean;
  onSelectWeldId?: (id: string | null) => void;
  onPlaceWeldAtPoint?: (pt: { x: number; y: number; z: number }) => void;
  onTogglePlaceWeld?: () => void;
  onToggleShowWeldSymbols?: (show: boolean) => void;
}

type CameraPreset = 'iso' | 'front' | 'side' | 'top';

function createGratingTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 3;
    for (let i = 0; i <= 256; i += 16) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 256);
      ctx.stroke();
    }
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 2;
    for (let j = 0; j <= 256; j += 32) {
      ctx.beginPath();
      ctx.moveTo(0, j);
      ctx.lineTo(256, j);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  return tex;
}

function createFloorGridTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#111318';
    ctx.fillRect(0, 0, 512, 512);
    ctx.strokeStyle = 'rgba(161, 161, 170, 0.14)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 512; i += 64) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(212, 20, 42, 0.28)';
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, 512, 512);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  return tex;
}

function disposeObject3D(obj: THREE.Object3D) {
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const m = child as THREE.Mesh;
      m.geometry?.dispose();
      if (Array.isArray(m.material)) {
        m.material.forEach((mat) => mat.dispose());
      } else if (m.material) {
        m.material.dispose();
      }
    } else if ((child as THREE.Sprite).isSprite) {
      const s = child as THREE.Sprite;
      s.material?.map?.dispose();
      s.material?.dispose();
    }
  });
}

function getUtilizationColor(util: number, defaultHex: number): number {
  if (util > 1.0) return 0xef4444;
  if (util > 0.85) return 0xf59e0b;
  if (util > 0.6) return 0x10b981;
  return defaultHex;
}

export const SketchFrame3DViewport: React.FC<SketchFrame3DViewportProps> = ({
  inputs,
  results,
  customSections,
  selectedWeldId,
  isPlacingWeld = false,
  onSelectWeldId,
  onPlaceWeldAtPoint,
  onTogglePlaceWeld,
  onToggleShowWeldSymbols,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [showStressColor, setShowStressColor] = useState(true);
  const [showWeldMap, setShowWeldMap] = useState(true);
  const [showWeldHeatMap, setShowWeldHeatMap] = useState(false);
  const [showVectors, setShowVectors] = useState(true);
  const [wireframeMode, setWireframeMode] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);

  const sceneCtrlRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: THREE.WebGLRenderer;
    controls: OrbitControls;
    platformGroup: THREE.Group;
    requestRender: () => void;
    setCameraPreset: (preset: CameraPreset) => void;
  } | null>(null);

  const resultsRef = useRef(results);
  resultsRef.current = results;
  const structuralPickMeshesRef = useRef<THREE.Object3D[]>([]);
  const weldPickMeshesRef = useRef<THREE.Object3D[]>([]);
  const boundsCenterRef = useRef<{ cx: number; cz: number }>({ cx: 0, cz: 0 });
  const isPlacingWeldRef = useRef(isPlacingWeld);
  isPlacingWeldRef.current = isPlacingWeld;
  const onSelectWeldIdRef = useRef(onSelectWeldId);
  onSelectWeldIdRef.current = onSelectWeldId;
  const onPlaceWeldAtPointRef = useRef(onPlaceWeldAtPoint);
  onPlaceWeldAtPointRef.current = onPlaceWeldAtPoint;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'h' && document.activeElement?.tagName !== 'INPUT') {
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('WebGL 3D rendering is unavailable in this browser context.');
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || 720, container.clientHeight || 480);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#090b10');
    scene.fog = new THREE.FogExp2('#090b10', 0.014);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      45,
      (container.clientWidth || 720) / (container.clientHeight || 480),
      0.1,
      140
    );
    camera.position.set(7.5, 5.8, 8.2);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI / 2 - 0.03;
    controls.minDistance = 2.0;
    controls.maxDistance = 36;
    controls.target.set(0, 1.1, 0);
    controls.update();

    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.85);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfffbeb, 2.2);
    keyLight.position.set(10, 16, 12);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -10;
    keyLight.shadow.camera.right = 10;
    keyLight.shadow.camera.top = 10;
    keyLight.shadow.camera.bottom = -10;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.9);
    rimLight.position.set(-10, 7, -10);
    scene.add(rimLight);

    const floorTex = createFloorGridTexture();
    floorTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(50, 50),
      new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.92, metalness: 0.05 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const platformGroup = new THREE.Group();
    scene.add(platformGroup);

    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let isDisposed = false;

    const afterDraw = (cb: () => void) => {
      try {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        if (!sync) {
          frameId = window.setTimeout(cb, 80);
          return;
        }
        gl.flush();
        const poll = () => {
          if (isDisposed) return;
          const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } catch {
        frameId = window.setTimeout(cb, 80);
      }
    };

    const requestRender = () => {
      if (isDisposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (isDisposed) return;
        renderDirty = false;
        controls.update();
        renderer.render(scene, camera);
        const done = () => {
          renderBusy = false;
          if (renderDirty) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    const setCameraPreset = (preset: CameraPreset) => {
      const res = resultsRef.current;
      const maxSpan = Math.max(4, res.boundingLengthX, res.boundingDepthZ, res.totalPlatformHeightMeters * 1.6);
      const midY = Math.max(0.8, res.totalPlatformHeightMeters * 0.55);
      controls.target.set(0, midY, 0);
      if (preset === 'iso') {
        camera.position.set(maxSpan * 1.15, maxSpan * 0.9, maxSpan * 1.2);
      } else if (preset === 'front') {
        camera.position.set(0, midY + 0.5, maxSpan * 1.6);
      } else if (preset === 'side') {
        camera.position.set(maxSpan * 1.6, midY + 0.5, 0);
      } else {
        camera.position.set(0, maxSpan * 1.85, 0.01);
      }
      requestRender();
    };

    controls.addEventListener('change', requestRender);

    const onResize = () => {
      if (!container || isDisposed) return;
      const w = container.clientWidth || 720;
      const h = container.clientHeight || 480;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    };
    window.addEventListener('resize', onResize);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('3D WebGL context was interrupted.');
    };
    const handleContextRestored = () => {
      setWebglError(null);
      requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const handlePointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const handlePointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (dist > 5) return; // Ignore camera orbit drags

      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);

      if (isPlacingWeldRef.current && onPlaceWeldAtPointRef.current) {
        const hits = raycaster.intersectObjects(structuralPickMeshesRef.current, false);
        if (hits.length > 0) {
          const hitPt = hits[0].point;
          const { cx, cz } = boundsCenterRef.current;
          onPlaceWeldAtPointRef.current({
            x: Number((hitPt.x + cx).toFixed(2)),
            y: Number(Math.max(0, hitPt.y).toFixed(2)),
            z: Number((hitPt.z + cz).toFixed(2)),
          });
        }
        return;
      }

      if (onSelectWeldIdRef.current && weldPickMeshesRef.current.length > 0) {
        const weldHits = raycaster.intersectObjects(weldPickMeshesRef.current, false);
        if (weldHits.length > 0) {
          const hitId = weldHits[0].object.userData?.weldNodeId as string | undefined;
          if (hitId) {
            onSelectWeldIdRef.current(hitId);
          }
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);

    sceneCtrlRef.current = {
      scene,
      camera,
      renderer,
      controls,
      platformGroup,
      requestRender,
      setCameraPreset,
    };

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    requestRender();

    return () => {
      isDisposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      controls.removeEventListener('change', requestRender);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      controls.dispose();
      floorTex.dispose();
      disposeObject3D(scene);
      renderer.dispose();
      sceneCtrlRef.current = null;
    };
  }, []);

  useEffect(() => {
    const ctrl = sceneCtrlRef.current;
    if (!ctrl) return;
    const { platformGroup, requestRender } = ctrl;

    while (platformGroup.children.length > 0) {
      const ch = platformGroup.children[0];
      platformGroup.remove(ch);
      disposeObject3D(ch);
    }

    const pts = inputs.perimeterPoints || [];
    if (pts.length < 3 || !results.isValidPolygon) {
      requestRender();
      return;
    }

    const cx = (results.minX + results.maxX) / 2;
    const cz = (results.minZ + results.maxZ) / 2;
    const to3X = (wx: number) => wx - cx;
    const to3Z = (wz: number) => wz - cz;
    boundsCenterRef.current = { cx, cz };
    const structuralPickMeshes: THREE.Object3D[] = [];
    const weldPickMeshes: THREE.Object3D[] = [];

    const allSections = [...STANDARD_SECTIONS, ...customSections];
    const perimSec =
      allSections.find((s) => s.id === inputs.perimeterBeamSectionId) || STANDARD_SECTIONS[0];
    const crossSec =
      allSections.find((s) => s.id === inputs.crossBeamSectionId) || perimSec;
    const colSec = resolveHollowBoxSection(
      allSections,
      inputs.columnSectionId,
      inputs.verticalSupportSpec,
      inputs.steelGrade
    );

    const beamD = Math.max(0.08, perimSec.depth / 1000);
    const beamW = Math.max(0.06, perimSec.width / 1000);
    const crossD = Math.max(0.06, crossSec.depth / 1000);
    const crossW = Math.max(0.05, crossSec.width / 1000);
    const colW = Math.max(0.06, colSec.width / 1000);
    const colD = Math.max(0.06, colSec.depth / 1000);

    const stories = results.storiesCount;
    const Hy = Math.max(0.5, inputs.platformHeightMeters || 1.6);
    const baseMetalCol =
      inputs.steelGrade === 'S275' || inputs.steelGrade === 'S355' ? 0x64748b : 0xb8c4d0;

    const gratingTex = createGratingTexture();
    const deckMat = new THREE.MeshStandardMaterial({
      map: gratingTex,
      roughness: 0.68,
      metalness: 0.35,
      wireframe: wireframeMode,
    });

    const addBeamAlong2D = (
      x1: number,
      z1: number,
      x2: number,
      z2: number,
      yCenter: number,
      w: number,
      h: number,
      colorHex: number
    ) => {
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      if (len < 0.05) return;
      const geo = new THREE.BoxGeometry(len, h, w);
      const mat = new THREE.MeshStandardMaterial({
        color: colorHex,
        metalness: 0.72,
        roughness: 0.34,
        wireframe: wireframeMode,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set((to3X(x1) + to3X(x2)) / 2, yCenter, (to3Z(z1) + to3Z(z2)) / 2);
      mesh.rotation.y = -Math.atan2(dz, dx);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      platformGroup.add(mesh);
      structuralPickMeshes.push(mesh);
    };

    // 1. Vertical Support Columns + Baseplates
    const totalLegH = stories * Hy;
    results.columns.forEach((col) => {
      const colColor = showStressColor
        ? getUtilizationColor(col.combinedUtil, baseMetalCol)
        : baseMetalCol;
      const colMat = new THREE.MeshStandardMaterial({
        color: colColor,
        metalness: 0.75,
        roughness: 0.32,
        wireframe: wireframeMode,
      });
      const legMesh = new THREE.Mesh(new THREE.BoxGeometry(colW, totalLegH, colD), colMat);
      legMesh.position.set(to3X(col.x), totalLegH / 2, to3Z(col.z));
      legMesh.castShadow = true;
      platformGroup.add(legMesh);
      structuralPickMeshes.push(legMesh);

      const bpW = Math.max(colW + 0.08, 0.22);
      const bpMat = new THREE.MeshStandardMaterial({
        color: showStressColor ? getUtilizationColor(col.baseUtil, 0x94a3b8) : 0x94a3b8,
        metalness: 0.8,
        roughness: 0.28,
        wireframe: wireframeMode,
      });
      const bp = new THREE.Mesh(new THREE.BoxGeometry(bpW, 0.018, bpW), bpMat);
      bp.position.set(to3X(col.x), 0.009, to3Z(col.z));
      platformGroup.add(bp);
      structuralPickMeshes.push(bp);

      const boltMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.25 });
      const bOff = bpW * 0.35;
      [
        [-bOff, -bOff],
        [bOff, -bOff],
        [-bOff, bOff],
        [bOff, bOff],
      ].forEach(([bx, bz]) => {
        const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.032, 6), boltMat);
        bolt.position.set(to3X(col.x) + bx, 0.022, to3Z(col.z) + bz);
        platformGroup.add(bolt);
      });
    });

    // 2. Story Frame Beams, Polygon Decking with Cutout Holes & Handrails
    const stIdx = Math.max(0, Math.min(pts.length - 1, inputs.stairEdgeIndex || 0));
    const railH = Math.max(0.9, inputs.handrailHeightMeters || 1.1);
    const railMat = new THREE.MeshStandardMaterial({
      color: 0xeab308,
      metalness: 0.45,
      roughness: 0.35,
      wireframe: wireframeMode,
    });

    // Polygon deck shape (x, -z so rotateX(-PI/2) maps to (x, 0, z))
    const deckShape = new THREE.Shape();
    pts.forEach((p, idx) => {
      const sx = to3X(p.x);
      const sy = -to3Z(p.z);
      if (idx === 0) deckShape.moveTo(sx, sy);
      else deckShape.lineTo(sx, sy);
    });
    deckShape.closePath();

    (inputs.cutouts || []).forEach((cut) => {
      const hPath = new THREE.Path();
      const hx = to3X(cut.cx);
      const hy = -to3Z(cut.cz);
      if (cut.shape === 'circular') {
        const r = Math.max(0.15, cut.diameter / 2);
        hPath.absarc(hx, hy, r, 0, Math.PI * 2, true);
      } else {
        const hw = Math.max(0.15, cut.widthX / 2);
        const hd = Math.max(0.15, cut.depthZ / 2);
        hPath.moveTo(hx - hw, hy - hd);
        hPath.lineTo(hx - hw, hy + hd);
        hPath.lineTo(hx + hw, hy + hd);
        hPath.lineTo(hx + hw, hy - hd);
        hPath.closePath();
      }
      deckShape.holes.push(hPath);
    });

    const deckGeo = new THREE.ExtrudeGeometry(deckShape, {
      depth: 0.028,
      bevelEnabled: false,
    });
    deckGeo.rotateX(-Math.PI / 2);

    for (let s = 1; s <= stories; s++) {
      const yDeck = s * Hy;

      // Perimeter & cross beams
      results.members.forEach((m) => {
        const isPerim = m.kind === 'perimeter';
        const colHex = showStressColor
          ? getUtilizationColor(m.maxUtil, isPerim ? baseMetalCol : 0x94a3b8)
          : isPerim
          ? baseMetalCol
          : 0x94a3b8;
        const h = isPerim ? beamD : crossD;
        const w = isPerim ? beamW : crossW;
        addBeamAlong2D(m.x1, m.z1, m.x2, m.z2, yDeck - h / 2, w, h, colHex);
      });

      // Deck slab
      const deckMesh = new THREE.Mesh(deckGeo, deckMat);
      deckMesh.position.y = yDeck;
      deckMesh.receiveShadow = true;
      platformGroup.add(deckMesh);
      structuralPickMeshes.push(deckMesh);

      // Perimeter handrails
      if (inputs.includeHandrails) {
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i];
          const b = pts[(i + 1) % pts.length];
          const edgeLen = Math.hypot(b.x - a.x, b.z - a.z);
          if (edgeLen < 0.25) continue;

          // If this is the stair entry edge on story 1, leave a clear stair gate gap
          const hasStairGap = i === stIdx && s === 1;
          const gateWidth = Math.min(edgeLen * 0.85, Math.max(0.7, inputs.stairWidthMeters || 1.0));
          const gapFrac = hasStairGap ? gateWidth / edgeLen : 0;

          const segmentsToRail: [number, number][] =
            hasStairGap && gapFrac < 0.9
              ? [
                  [0, 0.5 - gapFrac / 2],
                  [0.5 + gapFrac / 2, 1],
                ]
              : hasStairGap
              ? []
              : [[0, 1]];

          segmentsToRail.forEach(([t0, t1]) => {
            if (t1 - t0 < 0.05) return;
            const sx1 = a.x + t0 * (b.x - a.x);
            const sz1 = a.z + t0 * (b.z - a.z);
            const sx2 = a.x + t1 * (b.x - a.x);
            const sz2 = a.z + t1 * (b.z - a.z);

            addBeamAlong2D(sx1, sz1, sx2, sz2, yDeck + railH, 0.042, 0.042, 0xeab308);
            addBeamAlong2D(sx1, sz1, sx2, sz2, yDeck + railH * 0.5, 0.032, 0.032, 0xeab308);
            addBeamAlong2D(sx1, sz1, sx2, sz2, yDeck + 0.08, 0.02, 0.1, 0xfacc15);

            const segLen = Math.hypot(sx2 - sx1, sz2 - sz1);
            const posts = Math.max(2, Math.ceil(segLen / 1.2) + 1);
            for (let pi = 0; pi < posts; pi++) {
              const tp = pi / (posts - 1);
              const px = sx1 + tp * (sx2 - sx1);
              const pz = sz1 + tp * (sz2 - sz1);
              const post = new THREE.Mesh(
                new THREE.CylinderGeometry(0.022, 0.022, railH, 8),
                railMat
              );
              post.position.set(to3X(px), yDeck + railH / 2, to3Z(pz));
              platformGroup.add(post);
            }
          });
        }
      }
    }

    // 3. Cutout Silo Silhouettes & Cutout Guardrails
    const silMat = new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      transparent: true,
      opacity: 0.25,
      roughness: 0.4,
      depthWrite: false,
    });
    (inputs.cutouts || []).forEach((cut) => {
      const h = Math.max(0.8, cut.equipmentHeightMeters || 2.5);
      if (cut.shape === 'circular') {
        const cyl = new THREE.Mesh(
          new THREE.CylinderGeometry(cut.diameter / 2, cut.diameter / 2, h, 24),
          silMat
        );
        cyl.position.set(to3X(cut.cx), h / 2, to3Z(cut.cz));
        platformGroup.add(cyl);
      } else {
        const box = new THREE.Mesh(new THREE.BoxGeometry(cut.widthX, h, cut.depthZ), silMat);
        box.position.set(to3X(cut.cx), h / 2, to3Z(cut.cz));
        platformGroup.add(box);
      }
    });

    // 4. Staircase Extending Outward Perpendicular to Active Stair Edge
    if (pts.length >= 3) {
      const a = pts[stIdx];
      const b = pts[(stIdx + 1) % pts.length];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz) || 1;
      let signed = 0;
      for (let k = 0; k < pts.length; k++) {
        const p1 = pts[k];
        const p2 = pts[(k + 1) % pts.length];
        signed += p1.x * p2.z - p2.x * p1.z;
      }
      const sign = signed >= 0 ? 1 : -1;
      const outX = (dz / len) * sign;
      const outZ = (-dx / len) * sign;
      const tanX = dx / len;
      const tanZ = dz / len;

      const midX = (a.x + b.x) / 2;
      const midZ = (a.z + b.z) / 2;
      const run = Math.max(0.8, results.stairHorizontalRunMeters);
      const stairW = Math.max(0.7, inputs.stairWidthMeters || 1.0);
      const strLen = Math.hypot(Hy, run);
      const pitch = Math.atan2(Hy, run);
      const yaw = Math.atan2(outX, outZ);

      const stairGrp = new THREE.Group();
      stairGrp.position.set(to3X(midX), 0, to3Z(midZ));
      stairGrp.rotation.y = yaw;

      const strMat = new THREE.MeshStandardMaterial({
        color: baseMetalCol,
        metalness: 0.72,
        roughness: 0.34,
        wireframe: wireframeMode,
      });

      [-stairW / 2, stairW / 2].forEach((sx) => {
        const strMesh = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.18, strLen), strMat);
        strMesh.position.set(sx, Hy / 2, run / 2);
        strMesh.rotation.x = pitch;
        stairGrp.add(strMesh);

        if (inputs.includeHandrails) {
          const hrMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, strLen, 8), railMat);
          hrMesh.position.set(sx, Hy / 2 + 0.92, run / 2);
          hrMesh.rotation.x = pitch + Math.PI / 2;
          stairGrp.add(hrMesh);
        }
      });

      const nSteps = Math.max(2, results.stairNumberOfSteps);
      const treadMat = new THREE.MeshStandardMaterial({
        color: 0x475569,
        metalness: 0.5,
        roughness: 0.65,
        wireframe: wireframeMode,
      });
      for (let k = 1; k <= nSteps; k++) {
        const t = k / (nSteps + 0.5);
        const tread = new THREE.Mesh(new THREE.BoxGeometry(stairW - 0.05, 0.03, 0.24), treadMat);
        tread.position.set(0, Hy * (1 - t), run * t);
        stairGrp.add(tread);
      }

      // Suppress unused tanX/tanZ warning while ensuring valid coordinate frame
      if (Math.abs(tanX) + Math.abs(tanZ) > 0) {
        platformGroup.add(stairGrp);
      }
    }

    // 5. Equipment Point Load Box & Force Vectors
    if (showVectors && inputs.equipmentPointLoadKg > 0) {
      const ex = to3X(inputs.equipmentLoadPosition.x);
      const ez = to3Z(inputs.equipmentLoadPosition.z);
      const eqY = stories * Hy + 0.03;

      const skidMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.55, 0.4, 0.55),
        new THREE.MeshStandardMaterial({ color: 0xd4142a, roughness: 0.4, metalness: 0.3 })
      );
      skidMesh.position.set(ex, eqY + 0.2, ez);
      platformGroup.add(skidMesh);

      const arrow = new THREE.ArrowHelper(
        new THREE.Vector3(0, -1, 0),
        new THREE.Vector3(ex, eqY + 1.15, ez),
        0.65,
        0xf43f5e,
        0.18,
        0.12
      );
      platformGroup.add(arrow);
    }

    // 6. Weld Mapping Seam Collars, Heat Map Thermal Nodes & ISO 2553 Symbol Callouts
    const showSymbolsEnabled = inputs.weldMapping?.showWeldSymbols !== false;
    if ((showWeldMap || showWeldHeatMap) && results.weldHeatNodes.length > 0) {
      const colorMode = inputs.weldMapping?.colorMode || 'utilization_heat';
      results.weldHeatNodes.forEach((wn) => {
        const wx = to3X(wn.x);
        const wy = wn.y;
        const wz = to3Z(wn.z);
        const hexStr = getWeldMapColorHex(
          wn,
          showWeldHeatMap && !showWeldMap ? 'utilization_heat' : colorMode
        );
        const nodeCol = new THREE.Color(hexStr);
        const isSel = selectedWeldId === wn.id;
        const baseR = (isSel ? 0.115 : 0.075) * THREE.MathUtils.clamp(0.8 + wn.utilization * 0.45, 0.8, 1.4);

        const core = new THREE.Mesh(
          new THREE.SphereGeometry(baseR, 14, 10),
          new THREE.MeshBasicMaterial({ color: isSel ? 0xffffff : nodeCol })
        );
        core.position.set(wx, wy, wz);
        core.userData.weldNodeId = wn.id;
        platformGroup.add(core);
        weldPickMeshes.push(core);

        const collar = new THREE.Mesh(
          new THREE.TorusGeometry(baseR * 1.5, isSel ? 0.022 : 0.014, 8, 20),
          new THREE.MeshBasicMaterial({ color: nodeCol })
        );
        collar.rotation.x = Math.PI / 2;
        collar.position.set(wx, wy, wz);
        collar.userData.weldNodeId = wn.id;
        platformGroup.add(collar);
        weldPickMeshes.push(collar);

        if (showWeldHeatMap || isSel) {
          const halo = new THREE.Mesh(
            new THREE.SphereGeometry(baseR * 2.1, 14, 10),
            new THREE.MeshBasicMaterial({
              color: nodeCol,
              transparent: true,
              opacity: isSel ? 0.48 : 0.25,
              depthWrite: false,
            })
          );
          halo.position.set(wx, wy, wz);
          platformGroup.add(halo);
        }

        // Render ISO 2553 symbol tag sprites when enabled (or a clean label badge if selected)
        if (showSymbolsEnabled || isSel) {
          const canvas = createWeldSymbolTagCanvas(wn, showSymbolsEnabled, isSel, hexStr);
          const tex = new THREE.CanvasTexture(canvas);
          tex.colorSpace = THREE.SRGBColorSpace;
          const sprMat = new THREE.SpriteMaterial({
            map: tex,
            transparent: true,
            depthTest: false,
            depthWrite: false,
          });
          const sprite = new THREE.Sprite(sprMat);
          sprite.position.set(wx, wy + (isSel ? 0.36 : 0.28), wz);
          const sx = isSel ? 0.92 : 0.68;
          const sy = isSel ? 0.345 : 0.255;
          sprite.scale.set(sx, sy, 1);
          sprite.renderOrder = isSel ? 30 : 12;
          sprite.userData.weldNodeId = wn.id;
          platformGroup.add(sprite);
          weldPickMeshes.push(sprite);
        }
      });
    }

    structuralPickMeshesRef.current = structuralPickMeshes;
    weldPickMeshesRef.current = weldPickMeshes;

    requestRender();
  }, [
    inputs,
    results,
    customSections,
    selectedWeldId,
    showStressColor,
    showWeldMap,
    showWeldHeatMap,
    showVectors,
    wireframeMode,
  ]);

  const handlePreset = useCallback((p: CameraPreset) => {
    sceneCtrlRef.current?.setCameraPreset(p);
  }, []);

  const showSymbolsEnabled = inputs.weldMapping?.showWeldSymbols !== false;

  return (
    <div
      className={`relative w-full h-[460px] sm:h-[520px] rounded-xl overflow-hidden bg-slate-950 border border-slate-800 select-none ${
        isPlacingWeld ? 'cursor-crosshair' : 'cursor-grab'
      }`}
    >
      <div ref={mountRef} className="w-full h-full" />

      {/* Top-Center Interactive Weld Placement Mode Banner */}
      {isPlacingWeld && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 bg-syspal-red text-white px-3.5 py-2 rounded-xl shadow-lg border border-rose-300 flex items-center gap-2.5 text-xs font-bold">
          <Crosshair className="w-4 h-4 shrink-0 animate-pulse" />
          <span>Click any beam, column, cutout or baseplate on the 3D model to place an additional weld</span>
          {onTogglePlaceWeld && (
            <button
              type="button"
              onClick={onTogglePlaceWeld}
              className="px-2 py-0.5 bg-white text-syspal-red rounded text-[11px] font-extrabold cursor-pointer"
            >
              Cancel
            </button>
          )}
        </div>
      )}

      {/* Top-Left Spec Overlay */}
      <div className="absolute top-3 left-3 z-10 pointer-events-none bg-slate-900/90 border border-slate-700/80 rounded-lg px-3 py-2 text-xs text-slate-100">
        <div className="font-bold tracking-tight text-white">
          Generated 3D {results.storiesCount > 1 ? `${results.storiesCount}-Story ` : ''}Frame ({inputs.perimeterPoints.length}-Sided · {results.columns.length} Legs)
        </div>
        <div className="text-[11px] font-mono text-slate-300 mt-0.5">
          {results.boundingLengthX.toFixed(1)}m × {results.boundingDepthZ.toFixed(1)}m · {results.netWalkableAreaPerStoryM2.toFixed(1)} m²/tier · {results.weldHeatNodes.length} Mapped Welds
          {onSelectWeldId ? ' · Click weld to select' : ''}
        </div>
      </div>

      {/* Top-Right Weld Map / Heat Scale HUD */}
      {(showWeldMap || showWeldHeatMap) && (
        <div className="absolute top-3 right-3 z-10 pointer-events-none bg-slate-900/95 border border-orange-500/40 rounded-lg px-3 py-2 text-[11px] text-slate-100 shadow-lg w-56">
          <div className="flex items-center justify-between font-bold text-orange-300 mb-1">
            <span className="inline-flex items-center gap-1">
              <Flame className="w-3.5 h-3.5 text-orange-400" />
              <span>{showWeldHeatMap ? 'Weld Heat Map' : 'Weld Map Overlay'}</span>
            </span>
            <span className="font-mono text-white">
              Peak {(results.maxWeldUtilization * 100).toFixed(0)}%
            </span>
          </div>
          <div
            className="h-2 w-full rounded-full border border-slate-700"
            style={{
              background:
                'linear-gradient(90deg, #0284c7 0%, #10b981 45%, #f59e0b 78%, #ef4444 100%)',
            }}
          />
          <div className="flex justify-between text-[9px] font-mono text-slate-400 mt-1">
            <span>Cool</span>
            <span>Nominal</span>
            <span>100%+</span>
          </div>
          <div className="mt-1 pt-1 border-t border-slate-800 text-[10px] text-slate-300 flex justify-between">
            <span className="text-slate-400">Critical:</span>
            <span className="font-semibold text-white truncate max-w-[130px]" title={results.criticalWeldLabel}>
              {results.criticalWeldLabel}
            </span>
          </div>
        </div>
      )}

      {webglError && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950 text-slate-200 p-6 text-center">
          <p className="text-sm font-semibold">{webglError}</p>
        </div>
      )}

      {/* Collapsible Bottom Dock */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 w-[min(920px,96%)] flex flex-col items-center">
        <button
          type="button"
          onClick={() => setDockCollapsed(!dockCollapsed)}
          className="px-3 py-1 bg-slate-900/95 hover:bg-slate-800 text-slate-200 border border-b-0 border-slate-700 rounded-t-lg text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer"
        >
          {dockCollapsed ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
          <span>{dockCollapsed ? 'Show 3D Controls (H)' : 'Hide 3D Controls (H)'}</span>
        </button>

        {!dockCollapsed && (
          <div className="w-full bg-slate-900/95 border border-slate-700 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-100 shadow-lg">
            <div className="flex items-center gap-1 bg-slate-800 p-1 rounded-lg">
              {([
                { id: 'iso', label: '3D Iso' },
                { id: 'front', label: 'Front' },
                { id: 'side', label: 'Side' },
                { id: 'top', label: 'Plan' },
              ] as { id: CameraPreset; label: string }[]).map((cam) => (
                <button
                  key={cam.id}
                  type="button"
                  onClick={() => handlePreset(cam.id)}
                  className="px-2.5 py-1 rounded text-[11px] font-semibold text-slate-200 hover:bg-slate-700 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                >
                  {cam.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => handlePreset('iso')}
                title="Reset View"
                className="p-1 rounded text-slate-300 hover:bg-slate-700 hover:text-white cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-center flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setShowStressColor(!showStressColor)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                  showStressColor
                    ? 'bg-emerald-950 text-emerald-300 border-emerald-700'
                    : 'bg-slate-800 text-slate-300 border-slate-700'
                }`}
              >
                Stress Colors
              </button>
              <button
                type="button"
                onClick={() => setShowWeldMap(!showWeldMap)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1 ${
                  showWeldMap
                    ? 'bg-sky-950 text-sky-300 border-sky-600'
                    : 'bg-slate-800 text-slate-300 border-slate-700'
                }`}
              >
                <MapPin className="w-3 h-3" />
                <span>Weld Map</span>
              </button>
              <button
                type="button"
                onClick={() => setShowWeldHeatMap(!showWeldHeatMap)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1 ${
                  showWeldHeatMap
                    ? 'bg-orange-950 text-orange-300 border-orange-500'
                    : 'bg-slate-800 text-slate-300 border-slate-700'
                }`}
              >
                <Flame className="w-3 h-3" />
                <span>Weld Heat Map</span>
              </button>
              {onToggleShowWeldSymbols && (
                <button
                  type="button"
                  onClick={() => onToggleShowWeldSymbols(!showSymbolsEnabled)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1 ${
                    showSymbolsEnabled
                      ? 'bg-amber-950 text-amber-200 border-amber-500'
                      : 'bg-slate-800 text-slate-300 border-slate-700'
                  }`}
                >
                  <Tag className="w-3 h-3" />
                  <span>{showSymbolsEnabled ? 'ISO Symbols ON' : 'ISO Symbols OFF'}</span>
                </button>
              )}
              {onTogglePlaceWeld && (
                <button
                  type="button"
                  onClick={onTogglePlaceWeld}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1 ${
                    isPlacingWeld
                      ? 'bg-syspal-red text-white border-rose-400'
                      : 'bg-slate-800 text-slate-200 border-slate-600 hover:bg-slate-700'
                  }`}
                >
                  <Crosshair className="w-3 h-3" />
                  <span>{isPlacingWeld ? 'Cancel Add Weld' : '+ Place Weld'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowVectors(!showVectors)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                  showVectors
                    ? 'bg-syspal-red text-white border-syspal-red'
                    : 'bg-slate-800 text-slate-300 border-slate-700'
                }`}
              >
                Loads
              </button>
              <button
                type="button"
                onClick={() => setWireframeMode(!wireframeMode)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                  wireframeMode
                    ? 'bg-amber-950 text-amber-300 border-amber-700'
                    : 'bg-slate-800 text-slate-300 border-slate-700'
                }`}
              >
                Wireframe
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
