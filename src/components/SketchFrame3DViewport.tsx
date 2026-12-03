import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  MultiLevelStairStyle,
  SketchPlatformInputs,
  SketchPlatformResults,
  SteelSection,
} from '../types';
import { STANDARD_SECTIONS } from '../data/steelSections';
import { resolveHollowBoxSection, resolveServedStories } from '../utils/platform3dCalculations';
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

    // 2. Story Frame Beams, Polygon Decking with Cutout Holes, Handrails & Unified Multi-Level Stairs
    const stIdx = Math.max(0, Math.min(pts.length - 1, inputs.stairEdgeIndex || 0));
    const railH = Math.max(0.9, inputs.handrailHeightMeters || 1.1);
    const railMat = new THREE.MeshStandardMaterial({
      color: 0xeab308,
      metalness: 0.42,
      roughness: 0.36,
      wireframe: wireframeMode,
    });
    const darkSteelMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      metalness: 0.7,
      roughness: 0.42,
      wireframe: wireframeMode,
    });
    const strMat = new THREE.MeshStandardMaterial({
      color: baseMetalCol,
      metalness: 0.72,
      roughness: 0.34,
      wireframe: wireframeMode,
    });
    const treadMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      metalness: 0.5,
      roughness: 0.62,
      wireframe: wireframeMode,
    });
    const colStdMat = new THREE.MeshStandardMaterial({
      color: baseMetalCol,
      metalness: 0.75,
      roughness: 0.32,
      wireframe: wireframeMode,
    });

    const addBar3D = (p1: THREE.Vector3, p2: THREE.Vector3, r: number, mat: THREE.Material) => {
      const vec = new THREE.Vector3().subVectors(p2, p1);
      const len = vec.length();
      if (len < 0.01) return;
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 10), mat);
      mesh.position.copy(p1).addScaledVector(vec, 0.5);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vec.clone().normalize());
      mesh.castShadow = true;
      platformGroup.add(mesh);
    };

    const collarGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.014, 10);
    const knobGeo = new THREE.SphereGeometry(0.024, 10, 8);
    const addSketchRail3D = (
      wx1: number,
      y1: number,
      wz1: number,
      wx2: number,
      y2: number,
      wz2: number,
      includeToe = true
    ) => {
      const p1 = new THREE.Vector3(to3X(wx1), y1, to3Z(wz1));
      const p2 = new THREE.Vector3(to3X(wx2), y2, to3Z(wz2));
      const len = p1.distanceTo(p2);
      if (len < 0.06) return;
      const posts = Math.max(2, Math.ceil(len / 1.25) + 1);
      for (let pi = 0; pi < posts; pi++) {
        const tp = pi / (posts - 1);
        const pt = new THREE.Vector3().lerpVectors(p1, p2, tp);
        addBar3D(pt, new THREE.Vector3(pt.x, pt.y + railH, pt.z), 0.02, railMat);
        const collar = new THREE.Mesh(collarGeo, darkSteelMat);
        collar.position.set(pt.x, pt.y + 0.007, pt.z);
        platformGroup.add(collar);
        if (pi === 0 || pi === posts - 1) {
          const topKnob = new THREE.Mesh(knobGeo, railMat);
          topKnob.position.set(pt.x, pt.y + railH, pt.z);
          platformGroup.add(topKnob);
          const midKnob = new THREE.Mesh(knobGeo, railMat);
          midKnob.scale.setScalar(0.78);
          midKnob.position.set(pt.x, pt.y + railH * 0.5, pt.z);
          platformGroup.add(midKnob);
        }
      }
      addBar3D(
        new THREE.Vector3(p1.x, p1.y + railH, p1.z),
        new THREE.Vector3(p2.x, p2.y + railH, p2.z),
        0.022,
        railMat
      );
      addBar3D(
        new THREE.Vector3(p1.x, p1.y + railH * 0.5, p1.z),
        new THREE.Vector3(p2.x, p2.y + railH * 0.5, p2.z),
        0.016,
        railMat
      );
      if (includeToe && Math.abs(y2 - y1) < 0.15) {
        const pToe1 = new THREE.Vector3(p1.x, p1.y + 0.06, p1.z);
        const pToe2 = new THREE.Vector3(p2.x, p2.y + 0.06, p2.z);
        const toeVec = new THREE.Vector3().subVectors(pToe2, pToe1);
        const horizLen = toeVec.length();
        if (horizLen > 0.05) {
          const toe = new THREE.Mesh(new THREE.BoxGeometry(horizLen, 0.10, 0.014), railMat);
          toe.position.copy(pToe1).addScaledVector(toeVec, 0.5);
          toe.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), toeVec.clone().normalize());
          platformGroup.add(toe);
        }
      }
    };

    const addSketchTiltedStringer = (botPt: THREE.Vector3, topPt: THREE.Vector3) => {
      const dir = new THREE.Vector3().subVectors(topPt, botPt);
      const len = dir.length();
      if (len < 0.05) return;
      const xAxis = dir.clone().normalize();
      const worldUp = new THREE.Vector3(0, 1, 0);
      const zAxis = new THREE.Vector3().crossVectors(xAxis, worldUp).normalize();
      if (zAxis.lengthSq() < 0.001) zAxis.set(0, 0, 1);
      const yAxis = new THREE.Vector3().crossVectors(zAxis, xAxis).normalize();
      const rotMat = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);

      const webMesh = new THREE.Mesh(new THREE.BoxGeometry(len, 0.18, 0.042), strMat);
      webMesh.position.copy(botPt).addScaledVector(dir, 0.5).addScaledVector(yAxis, -0.025);
      webMesh.quaternion.setFromRotationMatrix(rotMat);
      webMesh.castShadow = true;
      platformGroup.add(webMesh);
    };

    const addSketchStairFlight = (
      topWX: number,
      topWZ: number,
      yTop: number,
      botWX: number,
      botWZ: number,
      yBot: number,
      flightW: number,
      stepCount: number,
      addGroundPad: boolean
    ) => {
      const dx = botWX - topWX;
      const dz = botWZ - topWZ;
      const runLen = Math.hypot(dx, dz) || 1;
      const dirX = dx / runLen;
      const dirZ = dz / runLen;
      const perpX = -dirZ;
      const perpZ = dirX;
      const flightYaw = -Math.atan2(dirZ, dirX);

      [-flightW / 2, flightW / 2].forEach((off) => {
        const topPt = new THREE.Vector3(to3X(topWX + perpX * off), yTop - 0.025, to3Z(topWZ + perpZ * off));
        const botPt = new THREE.Vector3(to3X(botWX + perpX * off), yBot, to3Z(botWZ + perpZ * off));
        addSketchTiltedStringer(botPt, topPt);
        if (addGroundPad) {
          const pad = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.024, 0.18), darkSteelMat);
          pad.position.set(botPt.x, 0.012, botPt.z);
          platformGroup.add(pad);
        }
      });

      const treadDepth = Math.max(0.20, Math.min(0.30, (results.stairStepGoingMm / 1000) * 1.04));
      const innerW = Math.max(0.3, flightW - 0.045);
      const treadGeo = new THREE.BoxGeometry(treadDepth, 0.03, innerW);
      const nosingGeo = new THREE.BoxGeometry(0.024, 0.01, innerW - 0.01);
      for (let k = 1; k <= stepCount; k++) {
        const frac = (k - 0.5) / stepCount;
        const tx = to3X(topWX + dirX * runLen * frac);
        const tz = to3Z(topWZ + dirZ * runLen * frac);
        const ty = yBot + (yTop - yBot) * (1 - frac);
        const tread = new THREE.Mesh(treadGeo, treadMat);
        tread.position.set(tx, ty, tz);
        tread.rotation.y = flightYaw;
        platformGroup.add(tread);
        const nosing = new THREE.Mesh(nosingGeo, railMat);
        nosing.position.set(
          tx + dirX * (treadDepth * 0.5 - 0.012),
          ty + 0.017,
          tz + dirZ * (treadDepth * 0.5 - 0.012)
        );
        nosing.rotation.y = flightYaw;
        platformGroup.add(nosing);
      }

      if (inputs.includeHandrails) {
        [-flightW / 2, flightW / 2].forEach((off) => {
          addSketchRail3D(
            botWX + perpX * off,
            yBot,
            botWZ + perpZ * off,
            topWX + perpX * off,
            yTop,
            topWZ + perpZ * off,
            false
          );
        });
      }
    };

    const addSketchLandingCol = (wx: number, wz: number, topY: number) => {
      const colH = Math.max(0.15, topY - 0.028);
      const cMesh = new THREE.Mesh(new THREE.BoxGeometry(0.09, colH, 0.09), colStdMat);
      cMesh.position.set(to3X(wx), colH / 2, to3Z(wz));
      cMesh.castShadow = true;
      platformGroup.add(cMesh);
      const bp = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.024, 0.20), darkSteelMat);
      bp.position.set(to3X(wx), 0.012, to3Z(wz));
      platformGroup.add(bp);
    };

    const addSketchOrientedLanding = (
      ox: number,
      oz: number,
      uX: number,
      uZ: number,
      nX: number,
      nZ: number,
      u0: number,
      u1: number,
      n0: number,
      n1: number,
      topY: number
    ) => {
      const lenU = Math.max(0.2, Math.abs(u1 - u0));
      const lenN = Math.max(0.2, Math.abs(n1 - n0));
      const uMid = (u0 + u1) / 2;
      const nMid = (n0 + n1) / 2;
      const cxW = ox + uX * uMid + nX * nMid;
      const czW = oz + uZ * uMid + nZ * nMid;
      const yaw = -Math.atan2(uZ, uX);

      const deckSlab = new THREE.Mesh(new THREE.BoxGeometry(lenU, 0.028, lenN), deckMat);
      deckSlab.position.set(to3X(cxW), topY + 0.014, to3Z(czW));
      deckSlab.rotation.y = yaw;
      platformGroup.add(deckSlab);

      const subMesh = new THREE.Mesh(new THREE.BoxGeometry(lenU * 0.96, 0.08, lenN * 0.94), darkSteelMat);
      subMesh.position.set(to3X(cxW), topY - 0.04, to3Z(czW));
      subMesh.rotation.y = yaw;
      platformGroup.add(subMesh);
    };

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

    const resolvedServed = resolveServedStories(stories, inputs.stairServedStories);
    const maxServedStory = Math.max(...resolvedServed);
    const activeMultiMode: MultiLevelStairStyle =
      maxServedStory > 1 ? inputs.stairMultiLevelMode || 'wrap_around' : 'straight_continuous';
    const wrapDir = inputs.stairWrapDirection || 'ccw';
    const storyEdgeGates: Record<number, { edgeIdx: number; tMin: number; tMax: number }[]> = {};
    const addEdgeGate = (sNum: number, edgeIdx: number, tA: number, tB: number) => {
      if (!resolvedServed.includes(sNum)) return;
      const tMin = Math.max(0, Math.min(1, Math.min(tA, tB)));
      const tMax = Math.max(0, Math.min(1, Math.max(tA, tB)));
      if (tMax - tMin < 0.05) return;
      if (!storyEdgeGates[sNum]) storyEdgeGates[sNum] = [];
      storyEdgeGates[sNum].push({ edgeIdx, tMin, tMax });
    };

    const run = Math.max(0.8, results.stairHorizontalRunMeters);
    const stairW = Math.max(0.65, inputs.stairWidthMeters || 1.0);
    const nSteps = Math.max(2, results.stairNumberOfSteps);

    if (pts.length >= 3) {
      let signed = 0;
      for (let k = 0; k < pts.length; k++) {
        const p1 = pts[k];
        const p2 = pts[(k + 1) % pts.length];
        signed += p1.x * p2.z - p2.x * p1.z;
      }
      const polySign = signed >= 0 ? 1 : -1;

      const getEdgeVectors = (eIdx: number) => {
        const ea = pts[eIdx];
        const eb = pts[(eIdx + 1) % pts.length];
        const dx = eb.x - ea.x;
        const dz = eb.z - ea.z;
        const len = Math.hypot(dx, dz) || 1;
        const tanX = dx / len;
        const tanZ = dz / len;
        const outX = tanZ * polySign;
        const outZ = -tanX * polySign;
        return { ea, eb, len, tanX, tanZ, outX, outZ };
      };

      if (maxServedStory === 1) {
        const ev = getEdgeVectors(stIdx);
        const gateFrac = Math.min(0.85, Math.max(0.7, stairW) / ev.len);
        addEdgeGate(1, stIdx, 0.5 - gateFrac / 2, 0.5 + gateFrac / 2);
        const midX = (ev.ea.x + ev.eb.x) / 2;
        const midZ = (ev.ea.z + ev.eb.z) / 2;
        addSketchStairFlight(
          midX,
          midZ,
          Hy + 0.028,
          midX + ev.outX * run,
          midZ + ev.outZ * run,
          0.028,
          Math.min(stairW, Math.max(0.6, ev.len - 0.12)),
          nSteps,
          true
        );
      } else if (activeMultiMode === 'wrap_around') {
        // March polygon edges in CCW or CW wrap order
        const forwardMarchesCCW = signed < 0;
        const stepDelta =
          (wrapDir === 'ccw' && forwardMarchesCCW) || (wrapDir === 'cw' && !forwardMarchesCCW)
            ? 1
            : -1;
        const nEdges = pts.length;
        const walkStrip = stairW + 0.08;
        let nextStartOffset = 0;

        for (let s = 1; s <= maxServedStory; s++) {
          const eIdx = ((stIdx + stepDelta * (s - 1)) % nEdges + nEdges) % nEdges;
          const nextEIdx = ((eIdx + stepDelta) % nEdges + nEdges) % nEdges;
          const ev = getEdgeVectors(eIdx);
          const nextEv = getEdgeVectors(nextEIdx);
          const travelForward = stepDelta === 1;
          const uDirX = travelForward ? ev.tanX : -ev.tanX;
          const uDirZ = travelForward ? ev.tanZ : -ev.tanZ;
          const originPt = travelForward ? ev.ea : ev.eb;

          const nextUDirX = travelForward ? nextEv.tanX : -nextEv.tanX;
          const nextUDirZ = travelForward ? nextEv.tanZ : -nextEv.tanZ;
          const nextOriginPt = travelForward ? nextEv.ea : nextEv.eb;

          const topY = s * Hy + 0.028;
          const botY = s === 1 ? 0.028 : (s - 1) * Hy + 0.028;
          const midN = 0.04 + stairW / 2;
          const vestLen = Math.min(1.0, Math.max(0.82, stairW));

          const uFlightTop =
            s === 1
              ? Math.max(0.25, ev.len - vestLen)
              : nextStartOffset + run;
          const uFlightBot = s === 1 ? uFlightTop - run : nextStartOffset;

          const topWX = originPt.x + uDirX * uFlightTop + ev.outX * midN;
          const topWZ = originPt.z + uDirZ * uFlightTop + ev.outZ * midN;
          const botWX = originPt.x + uDirX * uFlightBot + ev.outX * midN;
          const botWZ = originPt.z + uDirZ * uFlightBot + ev.outZ * midN;
          addSketchStairFlight(topWX, topWZ, topY, botWX, botWZ, botY, stairW, nSteps, s === 1);

          const hasNext = s < maxServedStory;
          const remOnEd = ev.len - uFlightTop;

          const ptL = (uV: number, nV: number): [number, number] => [
            originPt.x + uDirX * uV + ev.outX * nV,
            originPt.z + uDirZ * uV + ev.outZ * nV,
          ];
          const ptNextL = (uV: number, nV: number): [number, number] => [
            nextOriginPt.x + nextUDirX * uV + nextEv.outX * nV,
            nextOriginPt.z + nextUDirZ * uV + nextEv.outZ * nV,
          ];

          if (remOnEd >= 0.75) {
            const gLen = Math.min(remOnEd, Math.max(0.85, stairW));
            const uGateA = uFlightTop;
            const uGateB = Math.min(ev.len, uGateA + gLen);
            const uLandEnd = ev.len + (hasNext ? walkStrip : 0);

            addSketchOrientedLanding(
              originPt.x,
              originPt.z,
              uDirX,
              uDirZ,
              ev.outX,
              ev.outZ,
              uFlightTop,
              uLandEnd,
              0,
              walkStrip,
              s * Hy
            );

            [uFlightTop + 0.06, uLandEnd - 0.06].forEach((uc) => {
              const [lx, lz] = ptL(uc, walkStrip - 0.06);
              addSketchLandingCol(lx, lz, s * Hy);
            });

            if (resolvedServed.includes(s) && uGateB - uGateA > 0.35) {
              const tA = travelForward ? uGateA / ev.len : 1 - uGateB / ev.len;
              const tB = travelForward ? uGateB / ev.len : 1 - uGateA / ev.len;
              addEdgeGate(s, eIdx, tA, tB);
            }

            if (inputs.includeHandrails) {
              const [ox1, oz1] = ptL(uFlightTop + 0.02, walkStrip - 0.03);
              const [ox2, oz2] = ptL(uLandEnd - 0.02, walkStrip - 0.03);
              addSketchRail3D(ox1, topY, oz1, ox2, topY, oz2);

              const [fx1, fz1] = ptL(uLandEnd - 0.02, 0.02);
              const [fx2, fz2] = ptL(uLandEnd - 0.02, walkStrip - 0.03);
              addSketchRail3D(fx1, topY, fz1, fx2, topY, fz2);
            }

            nextStartOffset = 0;
          } else {
            // Wrap landing & access gate around corner onto `nextEIdx`
            const overPastCorner = Math.max(0, -remOnEd);
            const uOuterEnd = ev.len + overPastCorner + walkStrip;

            addSketchOrientedLanding(
              originPt.x,
              originPt.z,
              uDirX,
              uDirZ,
              ev.outX,
              ev.outZ,
              uFlightTop,
              uOuterEnd,
              0,
              walkStrip,
              s * Hy
            );

            [uFlightTop + 0.06, uOuterEnd - 0.06].forEach((uc) => {
              const [lx, lz] = ptL(uc, walkStrip - 0.06);
              addSketchLandingCol(lx, lz, s * Hy);
            });

            const nextGateW = Math.min(nextEv.len * 0.78, Math.max(0.90, stairW));
            const padOuterN = walkStrip + overPastCorner;
            const needCornerPad = resolvedServed.includes(s) || hasNext;

            if (needCornerPad) {
              addSketchOrientedLanding(
                nextOriginPt.x,
                nextOriginPt.z,
                nextUDirX,
                nextUDirZ,
                nextEv.outX,
                nextEv.outZ,
                0,
                nextGateW,
                0,
                padOuterN,
                s * Hy
              );
              const [pcx, pcz] = ptNextL(nextGateW - 0.06, padOuterN - 0.06);
              addSketchLandingCol(pcx, pcz, s * Hy);

              if (resolvedServed.includes(s)) {
                const tA = travelForward ? 0 : 1 - nextGateW / nextEv.len;
                const tB = travelForward ? nextGateW / nextEv.len : 1;
                addEdgeGate(s, nextEIdx, tA, tB);
              }
            }

            if (inputs.includeHandrails) {
              const [ox1, oz1] = ptL(uFlightTop + 0.02, walkStrip - 0.03);
              const [ox2, oz2] = ptL(uOuterEnd - 0.02, walkStrip - 0.03);
              addSketchRail3D(ox1, topY, oz1, ox2, topY, oz2);

              const [fx1, fz1] = ptL(uOuterEnd - 0.02, 0.02);
              const [fx2, fz2] = ptL(uOuterEnd - 0.02, walkStrip - 0.03);
              addSketchRail3D(fx1, topY, fz1, fx2, topY, fz2);

              if (needCornerPad) {
                const padOuterRailN = padOuterN - 0.03;
                const [bx1, bz1] = ptNextL(0.02, padOuterRailN);
                const [bx2, bz2] = ptNextL(nextGateW - 0.02, padOuterRailN);
                addSketchRail3D(bx1, topY, bz1, bx2, topY, bz2);

                if (overPastCorner > 0.08) {
                  const [wx1, wz1] = ptNextL(0.02, 0.02);
                  const [wx2, wz2] = ptNextL(0.02, overPastCorner);
                  addSketchRail3D(wx1, topY, wz1, wx2, topY, wz2);
                }

                if (hasNext) {
                  if (padOuterRailN - walkStrip > 0.08) {
                    const [nx1, nz1] = ptNextL(nextGateW - 0.02, walkStrip);
                    const [nx2, nz2] = ptNextL(nextGateW - 0.02, padOuterRailN);
                    addSketchRail3D(nx1, topY, nz1, nx2, topY, nz2);
                  }
                } else {
                  const [nx1, nz1] = ptNextL(nextGateW - 0.02, 0.02);
                  const [nx2, nz2] = ptNextL(nextGateW - 0.02, padOuterRailN);
                  addSketchRail3D(nx1, topY, nz1, nx2, topY, nz2);
                }
              }
            }

            nextStartOffset = hasNext ? nextGateW : 0;
          }
        }
      } else if (activeMultiMode === 'switchback_tower') {
        const ev = getEdgeVectors(stIdx);
        const laneGap = 0.14;
        const towerW = Math.max(stairW * 2 + laneGap, 1.5);
        const landD_sw = Math.max(0.95, stairW + 0.08);
        const halfRun = Math.max(0.95, run * 0.54);
        const halfLandD = Math.max(0.90, stairW + 0.05);
        const halfSteps = Math.max(2, Math.ceil(nSteps / 2));
        const laneOff = stairW / 2 + laneGap / 2;
        const midX = (ev.ea.x + ev.eb.x) / 2;
        const midZ = (ev.ea.z + ev.eb.z) / 2;

        const ptTw = (uOff: number, nDist: number): [number, number] => [
          midX + ev.tanX * uOff + ev.outX * nDist,
          midZ + ev.tanZ * uOff + ev.outZ * nDist,
        ];

        [-towerW / 2 + 0.05, towerW / 2 - 0.05].forEach((uC) => {
          [landD_sw - 0.05, landD_sw + halfRun + 0.05, landD_sw + halfRun + halfLandD - 0.05].forEach((nC) => {
            const [cxW, czW] = ptTw(uC, nC);
            addSketchLandingCol(cxW, czW, maxServedStory * Hy);
          });
        });

        const gateFrac = towerW >= ev.len - 0.16 ? 1 : Math.min(0.95, towerW / ev.len);
        for (let s = 1; s <= maxServedStory; s++) {
          const prevY = s === 1 ? 0.028 : (s - 1) * Hy + 0.028;
          const halfY = (s - 0.5) * Hy + 0.028;
          const topY = s * Hy + 0.028;

          addSketchOrientedLanding(midX, midZ, ev.tanX, ev.tanZ, ev.outX, ev.outZ, -towerW / 2, towerW / 2, 0, landD_sw, s * Hy);
          addSketchOrientedLanding(
            midX,
            midZ,
            ev.tanX,
            ev.tanZ,
            ev.outX,
            ev.outZ,
            -towerW / 2,
            towerW / 2,
            landD_sw + halfRun,
            landD_sw + halfRun + halfLandD,
            (s - 0.5) * Hy
          );

          const [lTopX, lTopZ] = ptTw(-laneOff, landD_sw + halfRun);
          const [lBotX, lBotZ] = ptTw(-laneOff, landD_sw);
          addSketchStairFlight(lTopX, lTopZ, halfY, lBotX, lBotZ, prevY, stairW, halfSteps, s === 1);

          const [uTopX, uTopZ] = ptTw(laneOff, landD_sw);
          const [uBotX, uBotZ] = ptTw(laneOff, landD_sw + halfRun);
          addSketchStairFlight(uTopX, uTopZ, topY, uBotX, uBotZ, halfY, stairW, halfSteps, false);

          if (resolvedServed.includes(s)) {
            addEdgeGate(s, stIdx, 0.5 - gateFrac / 2, 0.5 + gateFrac / 2);
          }

          if (inputs.includeHandrails) {
            const [s1x, s1z] = ptTw(-towerW / 2 + 0.02, 0.02);
            const [s2x, s2z] = ptTw(-towerW / 2 + 0.02, landD_sw - 0.02);
            const [s3x, s3z] = ptTw(towerW / 2 - 0.02, 0.02);
            const [s4x, s4z] = ptTw(towerW / 2 - 0.02, landD_sw - 0.02);
            addSketchRail3D(s1x, topY, s1z, s2x, topY, s2z);
            addSketchRail3D(s3x, topY, s3z, s4x, topY, s4z);
            if (s === maxServedStory) {
              const [mx, mz] = ptTw(0, landD_sw - 0.02);
              addSketchRail3D(s2x, topY, s2z, mx, topY, mz);
            }
            if (!resolvedServed.includes(s)) {
              addSketchRail3D(s1x, topY, s1z, s3x, topY, s3z);
            }

            const [h1x, h1z] = ptTw(-towerW / 2 + 0.02, landD_sw + halfRun + 0.02);
            const [h2x, h2z] = ptTw(-towerW / 2 + 0.02, landD_sw + halfRun + halfLandD - 0.03);
            const [h3x, h3z] = ptTw(towerW / 2 - 0.02, landD_sw + halfRun + halfLandD - 0.03);
            const [h4x, h4z] = ptTw(towerW / 2 - 0.02, landD_sw + halfRun + 0.02);
            addSketchRail3D(h1x, halfY, h1z, h2x, halfY, h2z);
            addSketchRail3D(h2x, halfY, h2z, h3x, halfY, h3z);
            addSketchRail3D(h4x, halfY, h4z, h3x, halfY, h3z);
          }
        }
      } else {
        // 'straight_continuous' along edge stIdx
        const ev = getEdgeVectors(stIdx);
        const landSegLen = Math.max(0.90, stairW);
        const walkStrip = stairW + 0.08;
        const midN = 0.04 + stairW / 2;
        const totalSeq = maxServedStory * (run + landSegLen);
        const seqStartU = totalSeq <= ev.len ? 0 : -Math.max(0, Math.min(run * 0.75, ev.len * 0.15));

        for (let s = 1; s <= maxServedStory; s++) {
          const topY = s * Hy + 0.028;
          const botY = s === 1 ? 0.028 : (s - 1) * Hy + 0.028;
          const uBot = seqStartU + (s - 1) * (run + landSegLen);
          const uTop = uBot + run;
          const uEnd = uTop + landSegLen;

          const topWX = ev.ea.x + ev.tanX * uTop + ev.outX * midN;
          const topWZ = ev.ea.z + ev.tanZ * uTop + ev.outZ * midN;
          const botWX = ev.ea.x + ev.tanX * uBot + ev.outX * midN;
          const botWZ = ev.ea.z + ev.tanZ * uBot + ev.outZ * midN;
          addSketchStairFlight(topWX, topWZ, topY, botWX, botWZ, botY, stairW, nSteps, s === 1);

          addSketchOrientedLanding(ev.ea.x, ev.ea.z, ev.tanX, ev.tanZ, ev.outX, ev.outZ, uTop, uEnd, 0, walkStrip, s * Hy);
          [uTop + 0.06, uEnd - 0.06].forEach((uc) => {
            addSketchLandingCol(ev.ea.x + ev.tanX * uc + ev.outX * (walkStrip - 0.06), ev.ea.z + ev.tanZ * uc + ev.outZ * (walkStrip - 0.06), s * Hy);
          });

          const ovMin = Math.max(0, uTop);
          const ovMax = Math.min(ev.len, uEnd);
          const fitsGateDirectly = ovMax - ovMin >= 0.35;
          const uBridgeMin = Math.max(0, ev.len - Math.max(0.90, stairW));
          const needsReturnBridge = resolvedServed.includes(s) && !fitsGateDirectly && uTop >= ev.len - 0.35;

          if (resolvedServed.includes(s) && fitsGateDirectly) {
            addEdgeGate(s, stIdx, ovMin / ev.len, ovMax / ev.len);
          }

          if (needsReturnBridge) {
            addSketchOrientedLanding(ev.ea.x, ev.ea.z, ev.tanX, ev.tanZ, ev.outX, ev.outZ, uBridgeMin, uEnd, walkStrip, walkStrip * 2, s * Hy);
            addSketchOrientedLanding(ev.ea.x, ev.ea.z, ev.tanX, ev.tanZ, ev.outX, ev.outZ, uBridgeMin, ev.len, 0, walkStrip, s * Hy);
            [uBridgeMin + 0.06, uEnd - 0.06].forEach((uc) => {
              addSketchLandingCol(ev.ea.x + ev.tanX * uc + ev.outX * (walkStrip * 2 - 0.06), ev.ea.z + ev.tanZ * uc + ev.outZ * (walkStrip * 2 - 0.06), s * Hy);
            });
            addEdgeGate(s, stIdx, uBridgeMin / ev.len, 1);

            if (inputs.includeHandrails) {
              const outBridgeN = walkStrip * 2 - 0.03;
              const ro1 = ev.ea.x + ev.tanX * (uBridgeMin + 0.02) + ev.outX * outBridgeN;
              const rz1 = ev.ea.z + ev.tanZ * (uBridgeMin + 0.02) + ev.outZ * outBridgeN;
              const ro2 = ev.ea.x + ev.tanX * (uEnd - 0.02) + ev.outX * outBridgeN;
              const rz2 = ev.ea.z + ev.tanZ * (uEnd - 0.02) + ev.outZ * outBridgeN;
              addSketchRail3D(ro1, topY, rz1, ro2, topY, rz2);
              const rb1 = ev.ea.x + ev.tanX * (uBridgeMin + 0.02) + ev.outX * 0.02;
              const rbz1 = ev.ea.z + ev.tanZ * (uBridgeMin + 0.02) + ev.outZ * 0.02;
              addSketchRail3D(rb1, topY, rbz1, ro1, topY, rz1);
              const re1 = ev.ea.x + ev.tanX * (uEnd - 0.02) + ev.outX * (walkStrip - 0.03);
              const rez1 = ev.ea.z + ev.tanZ * (uEnd - 0.02) + ev.outZ * (walkStrip - 0.03);
              addSketchRail3D(re1, topY, rez1, ro2, topY, rz2);
              const ri1 = ev.ea.x + ev.tanX * ev.len + ev.outX * (walkStrip - 0.03);
              const riz1 = ev.ea.z + ev.tanZ * ev.len + ev.outZ * (walkStrip - 0.03);
              const ri2 = ev.ea.x + ev.tanX * (uTop + 0.02) + ev.outX * (walkStrip - 0.03);
              const riz2 = ev.ea.z + ev.tanZ * (uTop + 0.02) + ev.outZ * (walkStrip - 0.03);
              addSketchRail3D(ri1, topY, riz1, ri2, topY, riz2);
            }
          }

          if (inputs.includeHandrails) {
            if (!needsReturnBridge) {
              const ox1 = ev.ea.x + ev.tanX * (uTop + 0.02) + ev.outX * (walkStrip - 0.03);
              const oz1 = ev.ea.z + ev.tanZ * (uTop + 0.02) + ev.outZ * (walkStrip - 0.03);
              const ox2 = ev.ea.x + ev.tanX * (uEnd - 0.02) + ev.outX * (walkStrip - 0.03);
              const oz2 = ev.ea.z + ev.tanZ * (uEnd - 0.02) + ev.outZ * (walkStrip - 0.03);
              addSketchRail3D(ox1, topY, oz1, ox2, topY, oz2);
            }
            if (s === maxServedStory) {
              const ex1 = ev.ea.x + ev.tanX * (uEnd - 0.02) + ev.outX * 0.02;
              const ez1 = ev.ea.z + ev.tanZ * (uEnd - 0.02) + ev.outZ * 0.02;
              const ox2 = ev.ea.x + ev.tanX * (uEnd - 0.02) + ev.outX * (walkStrip - 0.03);
              const oz2 = ev.ea.z + ev.tanZ * (uEnd - 0.02) + ev.outZ * (walkStrip - 0.03);
              addSketchRail3D(ex1, topY, ez1, ox2, topY, oz2);
            }
            if (!resolvedServed.includes(s) || needsReturnBridge) {
              const innerStartU = needsReturnBridge ? Math.max(uTop + 0.02, ev.len) : uTop + 0.02;
              if (uEnd - 0.02 - innerStartU > 0.1) {
                const ix1 = ev.ea.x + ev.tanX * innerStartU + ev.outX * 0.03;
                const iz1 = ev.ea.z + ev.tanZ * innerStartU + ev.outZ * 0.03;
                const ix2 = ev.ea.x + ev.tanX * (uEnd - 0.02) + ev.outX * 0.03;
                const iz2 = ev.ea.z + ev.tanZ * (uEnd - 0.02) + ev.outZ * 0.03;
                addSketchRail3D(ix1, topY, iz1, ix2, topY, iz2);
              }
            }
          }
        }
      }
    }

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

      // Clean tubular perimeter handrails opening ONLY at served gates on story `s`
      if (inputs.includeHandrails) {
        const gatesForStory = storyEdgeGates[s] || [];
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i];
          const b = pts[(i + 1) % pts.length];
          const edgeLen = Math.hypot(b.x - a.x, b.z - a.z);
          if (edgeLen < 0.25) continue;

          const edgeGaps = gatesForStory
            .filter((g) => g.edgeIdx === i)
            .map((g): [number, number] => [g.tMin, g.tMax])
            .sort((g1, g2) => g1[0] - g2[0]);

          const segmentsToRail: [number, number][] = [];
          let curT = 0;
          for (const [g0, g1] of edgeGaps) {
            if (g0 - curT > 0.04) segmentsToRail.push([curT, g0]);
            curT = Math.max(curT, g1);
          }
          if (1 - curT > 0.04) segmentsToRail.push([curT, 1]);

          segmentsToRail.forEach(([t0, t1]) => {
            if (t1 - t0 < 0.04) return;
            const sx1 = a.x + t0 * (b.x - a.x);
            const sz1 = a.z + t0 * (b.z - a.z);
            const sx2 = a.x + t1 * (b.x - a.x);
            const sz2 = a.z + t1 * (b.z - a.z);
            addSketchRail3D(sx1, yDeck + 0.028, sz1, sx2, yDeck + 0.028, sz2);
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
