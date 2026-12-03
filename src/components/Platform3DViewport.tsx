import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { AccessPlatform3DInputs, AccessPlatform3DResults, MultiLevelStairStyle, ResolvedCutoutBox, StairPlacement, SteelSection } from '../types';
import { STANDARD_SECTIONS, STEEL_GRADES } from '../data/steelSections';
import { resolveHollowBoxSection, resolveServedStories } from '../utils/platform3dCalculations';
import { Eye, EyeOff, RotateCcw, Flame, MapPin, Crosshair, Tag } from 'lucide-react';
import { NumericInput } from './NumericInput';
import { getWeldMapColorHex, createWeldSymbolTagCanvas } from '../utils/weldMappingHelpers';

interface Platform3DViewportProps {
  inputs: AccessPlatform3DInputs;
  results: AccessPlatform3DResults;
  customSections: SteelSection[];
  selectedWeldId?: string | null;
  isPlacingWeld?: boolean;
  onSelectWeldId?: (id: string | null) => void;
  onPlaceWeldAtPoint?: (pt: { x: number; y: number; z: number }) => void;
  onTogglePlaceWeld?: () => void;
  onToggleShowWeldSymbols?: (show: boolean) => void;
  onLegsQuantityChange?: (qty: number) => void;
}

type CameraPreset = 'iso' | 'front' | 'side' | 'top';

const _camTargetPos = new THREE.Vector3();
const _camTargetLook = new THREE.Vector3();

function createIBeamShape(depthM: number, widthM: number, twM: number, tfM: number): THREE.Shape {
  const hw = widthM / 2;
  const hh = depthM / 2;
  const htw = twM / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, -hh);
  shape.lineTo(hw, -hh);
  shape.lineTo(hw, -hh + tfM);
  shape.lineTo(htw, -hh + tfM);
  shape.lineTo(htw, hh - tfM);
  shape.lineTo(hw, hh - tfM);
  shape.lineTo(hw, hh);
  shape.lineTo(-hw, hh);
  shape.lineTo(-hw, hh - tfM);
  shape.lineTo(-htw, hh - tfM);
  shape.lineTo(-htw, -hh + tfM);
  shape.lineTo(-hw, -hh + tfM);
  shape.closePath();
  return shape;
}

function createDeckGratingTexture(): THREE.CanvasTexture {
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
  tex.repeat.set(6, 4);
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

export const Platform3DViewport: React.FC<Platform3DViewportProps> = ({
  inputs,
  results,
  customSections,
  selectedWeldId = null,
  isPlacingWeld = false,
  onSelectWeldId,
  onPlaceWeldAtPoint,
  onTogglePlaceWeld,
  onToggleShowWeldSymbols,
  onLegsQuantityChange,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [showStressColor, setShowStressColor] = useState(true);
  const [showWeldHeatMap, setShowWeldHeatMap] = useState(false);
  const [showWeldMap, setShowWeldMap] = useState(false);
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
    isSoftwareGl: boolean;
  } | null>(null);

  const inputsRef = useRef(inputs);
  inputsRef.current = inputs;
  const structuralPickMeshesRef = useRef<THREE.Object3D[]>([]);
  const weldPickMeshesRef = useRef<THREE.Object3D[]>([]);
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
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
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
      setWebglError('WebGL context unavailable in this browser.');
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = container.clientWidth || 900;
    const height = container.clientHeight || 480;
    renderer.setSize(width, height);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('3D viewport paused (WebGL context lost).');
    };
    const onContextRestored = () => setWebglError(null);
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x101114);
    scene.fog = new THREE.Fog(0x101114, 18, 48);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 160);
    camera.position.set(7.2, 4.8, 7.8);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI / 2 - 0.02;
    controls.minDistance = 2.2;
    controls.maxDistance = 55;
    controls.target.set(0, 1.4, 0);
    controls.update();

    const hemiLight = new THREE.HemisphereLight(0xf1f5f9, 0x18181b, 0.8);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 2.1);
    keyLight.position.set(9, 14, 9);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 36;
    keyLight.shadow.camera.left = -10;
    keyLight.shadow.camera.right = 10;
    keyLight.shadow.camera.top = 10;
    keyLight.shadow.camera.bottom = -10;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xe2e8f0, 0.85);
    rimLight.position.set(-9, 7, -8);
    scene.add(rimLight);

    const floorTex = createFloorGridTexture();
    floorTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const floorGeo = new THREE.PlaneGeometry(46, 46);
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.86,
      metalness: 0.1,
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    const platformGroup = new THREE.Group();
    scene.add(platformGroup);

    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let transitioning = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const requestRender = () => {
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        renderDirty = false;
        if (transitioning) {
          camera.position.lerp(_camTargetPos, 0.16);
          controls.target.lerp(_camTargetLook, 0.16);
          if (camera.position.distanceTo(_camTargetPos) < 0.04) {
            camera.position.copy(_camTargetPos);
            controls.target.copy(_camTargetLook);
            transitioning = false;
          } else {
            renderDirty = true;
          }
        }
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
      const cur = inputsRef.current;
      const stories = Math.max(1, Math.min(6, Math.round(cur.numberOfStories || 1)));
      const totalH = cur.platformHeightMeters * stories;
      const dist = Math.max(cur.platformLengthMeters, cur.platformDepthMeters + 2.0, totalH * 1.15) * 1.4 + 2.8;
      const midY = totalH * 0.52;
      _camTargetLook.set(0, midY, 0);
      if (preset === 'front') {
        _camTargetPos.set(0, midY + 0.4, dist);
      } else if (preset === 'side') {
        _camTargetPos.set(dist, midY + 0.4, 0);
      } else if (preset === 'top') {
        _camTargetPos.set(0, dist * 1.35, 0.01);
      } else {
        _camTargetPos.set(dist * 0.72, midY + dist * 0.44, dist * 0.78);
      }
      if (isSoftwareGl) {
        camera.position.copy(_camTargetPos);
        controls.target.copy(_camTargetLook);
        transitioning = false;
      } else {
        transitioning = true;
      }
      requestRender();
    };

    controls.addEventListener('change', requestRender);
    controls.addEventListener('start', () => {
      transitioning = false;
    });

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 900;
      const h = container.clientHeight || 480;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    };
    const resizeObserver = new ResizeObserver(onResize);
    resizeObserver.observe(container);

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
      if (dist > 5) return;

      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);

      if (isPlacingWeldRef.current && onPlaceWeldAtPointRef.current) {
        const hits = raycaster.intersectObjects(structuralPickMeshesRef.current, false);
        if (hits.length > 0) {
          const hitPt = hits[0].point;
          const cur = inputsRef.current;
          onPlaceWeldAtPointRef.current({
            x: Number((hitPt.x + (cur.platformLengthMeters || 4) / 2).toFixed(2)),
            y: Number(Math.max(0, hitPt.y).toFixed(2)),
            z: Number((hitPt.z + (cur.platformDepthMeters || 3) / 2).toFixed(2)),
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
      isSoftwareGl,
    };

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    requestRender();

    return () => {
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('change', requestRender);
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      disposeObject3D(platformGroup);
      floorGeo.dispose();
      floorMat.dispose();
      floorTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
      sceneCtrlRef.current = null;
    };
  }, []);

  // Build 4-Post Access Platform + Steps + Handrails + Remote Mass Block
  useEffect(() => {
    const ctrl = sceneCtrlRef.current;
    if (!ctrl) return;
    const { platformGroup, requestRender } = ctrl;

    disposeObject3D(platformGroup);
    platformGroup.clear();

    const allSections = [...STANDARD_SECTIONS, ...customSections];
    const beamSec = allSections.find((s) => s.id === inputs.perimeterBeamSectionId) || STANDARD_SECTIONS[4];
    const colSec = resolveHollowBoxSection(
      allSections,
      inputs.columnSectionId,
      inputs.verticalSupportSpec
    );
    const isStainless = inputs.useCustomMaterial
      ? !!inputs.customMaterial?.isStainlessOrAlloy
      : !!STEEL_GRADES[inputs.steelGrade]?.isStainless;

    const Lx = Math.max(1.2, inputs.platformLengthMeters);
    const Dz = Math.max(0.8, inputs.platformDepthMeters);
    const Hy = Math.max(0.5, inputs.platformHeightMeters);

    const beamD = Math.max(0.055, beamSec.depth / 1000);
    const beamW = Math.max(0.055, beamSec.width / 1000);
    const colD = Math.max(0.045, colSec.depth / 1000);
    const colW = Math.max(0.045, colSec.width / 1000);

    const maxBeamUtil = Math.max(results.beamBendingUtilization, results.beamShearUtilization, results.beamDeflectionUtilization);
    const beamColor = showWeldHeatMap
      ? 0x334155
      : showStressColor
      ? maxBeamUtil > 1.0
        ? 0xef4444
        : maxBeamUtil > 0.78
        ? 0xf59e0b
        : 0x10b981
      : isStainless
      ? 0xdce1e8
      : 0xd4142a;

    const colColor = showWeldHeatMap
      ? 0x263142
      : showStressColor
      ? results.columnCombinedUtilization > 1.0
        ? 0xef4444
        : results.columnCombinedUtilization > 0.78
        ? 0xf59e0b
        : 0x10b981
      : isStainless
      ? 0xd1d5db
      : 0x27272a;

    const beamMat = new THREE.MeshPhysicalMaterial({
      color: beamColor,
      metalness: isStainless ? 0.9 : 0.65,
      roughness: isStainless ? 0.24 : 0.36,
      wireframe: wireframeMode,
    });

    const colMat = new THREE.MeshStandardMaterial({
      color: colColor,
      metalness: isStainless ? 0.88 : 0.55,
      roughness: isStainless ? 0.28 : 0.45,
      wireframe: wireframeMode,
    });

    const railYellowMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      metalness: 0.25,
      roughness: 0.42,
      wireframe: wireframeMode,
    });

    const darkSteelMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      metalness: 0.7,
      roughness: 0.45,
      wireframe: wireframeMode,
    });

    const deckTex = createDeckGratingTexture();
    const deckMat = new THREE.MeshStandardMaterial({
      map: deckTex,
      metalness: 0.5,
      roughness: 0.55,
      wireframe: wireframeMode,
    });

    const remoteDeadMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      metalness: 0.35,
      roughness: 0.46,
      wireframe: wireframeMode,
    });

    const remoteLiveMat = new THREE.MeshStandardMaterial({
      color: 0xd97706,
      metalness: 0.32,
      roughness: 0.48,
      wireframe: wireframeMode,
    });

    const addBar = (p1: THREE.Vector3, p2: THREE.Vector3, radiusOrWidth: number, mat: THREE.Material, cylindrical = true) => {
      const vec = new THREE.Vector3().subVectors(p2, p1);
      const len = vec.length();
      if (len < 0.01) return;
      const geo = cylindrical
        ? new THREE.CylinderGeometry(radiusOrWidth, radiusOrWidth, len, 12)
        : new THREE.BoxGeometry(radiusOrWidth, len, radiusOrWidth * 0.45);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(p1).addScaledVector(vec, 0.5);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vec.clone().normalize());
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      platformGroup.add(mesh);
    };

    const storiesCount = Math.max(1, Math.min(6, Math.round(inputs.numberOfStories || 1)));
    const totalHeightY = storiesCount * Hy;
    const baseOffsetY = inputs.baseSupportType === 'heavy_duty_castors' ? 0.20 : 0.03;

    // 1. Cutout-Adjusted Support Posts + Bases (Perimeter + Boxed Cutout Corners with per-leg topStory)
    const wheelGeo = new THREE.CylinderGeometry(0.095, 0.095, 0.07, 16);
    wheelGeo.rotateZ(Math.PI / 2);
    const padGeo = new THREE.BoxGeometry(Math.max(0.22, colW + 0.14), 0.03, Math.max(0.22, colD + 0.14));

    const drawnPts =
      inputs.drawnTopFrame?.enabled && (inputs.drawnTopFrame.perimeterPoints || []).length >= 3
        ? inputs.drawnTopFrame.perimeterPoints
        : null;
    const drawnMinX = drawnPts ? Math.min(...drawnPts.map((p) => p.x)) : 0;
    const drawnMinZ = drawnPts ? Math.min(...drawnPts.map((p) => p.z)) : 0;
    const toDrawnWX = (x: number) => -Lx / 2 + (x - drawnMinX);
    const toDrawnWZ = (z: number) => -Dz / 2 + (z - drawnMinZ);
    const isCustomDrawnPoly =
      !!drawnPts &&
      (drawnPts.length !== 4 ||
        drawnPts.some((p, i) => {
          const q = drawnPts[(i + 1) % drawnPts.length];
          return Math.abs(q.x - p.x) > 0.05 && Math.abs(q.z - p.z) > 0.05;
        }));

    const resolvedLegs = results.resolvedLegPositionsMeters || [];
    const customPolyLegs: {
      wx: number;
      wz: number;
      kind: 'perimeter' | 'cutout_box';
      reactionUlsKn: number;
      topStory: number;
    }[] = [];
    if (isCustomDrawnPoly && drawnPts) {
      drawnPts.forEach((pt, idx) => {
        if (pt.hasLeg !== false) {
          customPolyLegs.push({
            wx: toDrawnWX(pt.x),
            wz: toDrawnWZ(pt.z),
            kind: 'perimeter',
            reactionUlsKn: results.maxCornerReactionKn * 0.85,
            topStory: storiesCount,
          });
        }
        const next = drawnPts[(idx + 1) % drawnPts.length];
        const edgeLen = Math.hypot(next.x - pt.x, next.z - pt.z);
        if (edgeLen > 3.2) {
          const nDiv = Math.ceil(edgeLen / 3.2);
          for (let d = 1; d < nDiv; d++) {
            const t = d / nDiv;
            customPolyLegs.push({
              wx: toDrawnWX(pt.x + (next.x - pt.x) * t),
              wz: toDrawnWZ(pt.z + (next.z - pt.z) * t),
              kind: 'perimeter',
              reactionUlsKn: results.reactionIntermediateMaxKn || results.maxCornerReactionKn * 0.75,
              topStory: storiesCount,
            });
          }
        }
      });
    }

    const legPositions: {
      wx: number;
      wz: number;
      kind: 'perimeter' | 'cutout_box';
      reactionUlsKn: number;
      topStory: number;
    }[] =
      isCustomDrawnPoly && customPolyLegs.length > 0
        ? customPolyLegs
        : resolvedLegs.length > 0
        ? resolvedLegs.map((l) => ({
            wx: -Lx / 2 + l.x,
            wz: -Dz / 2 + l.z,
            kind: l.kind,
            reactionUlsKn: l.reactionUlsKn,
            topStory: Math.max(1, Math.min(storiesCount, l.topStory || storiesCount)),
          }))
        : [
            { wx: -Lx / 2, wz: Dz / 2, kind: 'perimeter', reactionUlsKn: results.reactionFLKn, topStory: storiesCount },
            { wx: Lx / 2, wz: Dz / 2, kind: 'perimeter', reactionUlsKn: results.reactionFRKn, topStory: storiesCount },
            { wx: -Lx / 2, wz: -Dz / 2, kind: 'perimeter', reactionUlsKn: results.reactionRLKn, topStory: storiesCount },
            { wx: Lx / 2, wz: -Dz / 2, kind: 'perimeter', reactionUlsKn: results.reactionRRKn, topStory: storiesCount },
          ];

    legPositions.forEach(({ wx: cx, wz: cz, topStory: legTopStory }) => {
      const colHeight = Math.max(0.2, legTopStory * Hy - baseOffsetY);
      const colGeo =
        colSec.category === 'CHS'
          ? new THREE.CylinderGeometry(colD / 2, colD / 2, colHeight, 18)
          : new THREE.BoxGeometry(colW, colHeight, colD);
      const colMesh = new THREE.Mesh(colGeo, colMat);
      colMesh.position.set(cx, baseOffsetY + colHeight / 2, cz);
      colMesh.castShadow = true;
      colMesh.receiveShadow = true;
      platformGroup.add(colMesh);

      if (inputs.baseSupportType === 'heavy_duty_castors') {
        const wheel = new THREE.Mesh(wheelGeo, darkSteelMat);
        wheel.position.set(cx, 0.095, cz);
        wheel.castShadow = true;
        platformGroup.add(wheel);
        const fork = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.10, 0.14), railYellowMat);
        fork.position.set(cx, 0.15, cz);
        platformGroup.add(fork);
      } else {
        const pad = new THREE.Mesh(padGeo, darkSteelMat);
        pad.position.set(cx, 0.015, cz);
        pad.receiveShadow = true;
        platformGroup.add(pad);
      }
    });

    // Multi-Cutout Helper & Per-Story Deck Builder (Silos, Weigh Heads, Edge U-Notches)
    const allResolvedCutouts: ResolvedCutoutBox[] = results.resolvedCutouts || [];
    const halfDeckX = (Lx + colW) / 2;
    const halfDeckZ = (Dz + colW) / 2;
    const deckThickness = 0.04;

    const subtractIntervals = (minV: number, maxV: number, rawGaps: [number, number][], minSeg = 0.08): [number, number][] => {
      const gaps = rawGaps
        .map(([a, b]): [number, number] => [Math.max(minV, Math.min(a, b)), Math.min(maxV, Math.max(a, b))])
        .filter(([a, b]) => b - a > 0.02)
        .sort((g1, g2) => g1[0] - g2[0]);
      const merged: [number, number][] = [];
      for (const g of gaps) {
        const last = merged[merged.length - 1];
        if (last && g[0] <= last[1] + 0.02) {
          last[1] = Math.max(last[1], g[1]);
        } else {
          merged.push([g[0], g[1]]);
        }
      }
      const out: [number, number][] = [];
      let cur = minV;
      for (const [g0, g1] of merged) {
        if (g0 - cur >= minSeg) out.push([cur, g0]);
        cur = Math.max(cur, g1);
      }
      if (maxV - cur >= minSeg) out.push([cur, maxV]);
      return out;
    };

    const getWorldCutRect = (c: ResolvedCutoutBox) => {
      const wx = -Lx / 2 + c.cx;
      const wz = -Dz / 2 + c.cz;
      const ox1 = Math.max(-halfDeckX, -Lx / 2 + c.openX1);
      const ox2 = Math.min(halfDeckX, -Lx / 2 + c.openX2);
      const oz1 = Math.max(-halfDeckZ, -Dz / 2 + c.openZ1);
      const oz2 = Math.min(halfDeckZ, -Dz / 2 + c.openZ2);
      const bx1 = -Lx / 2 + c.x1;
      const bx2 = -Lx / 2 + c.x2;
      const bz1 = -Dz / 2 + c.z1;
      const bz2 = -Dz / 2 + c.z2;
      return { wx, wz, ox1, ox2, oz1, oz2, bx1, bx2, bz1, bz2 };
    };

    const buildDeckGeoForStory = (storyCuts: ResolvedCutoutBox[]): THREE.BufferGeometry => {
      if (storyCuts.length === 0) {
        const g = new THREE.BoxGeometry(Lx + colW, deckThickness, Dz + colW);
        g.translate(0, deckThickness / 2, 0);
        return g;
      }

      const shape = new THREE.Shape();
      // Collect single-edge rectangular notches for outer perimeter trace
      const frontNotches: { x1: number; x2: number; sy2: number }[] = [];
      const rearNotches: { x1: number; x2: number; sy1: number }[] = [];
      const leftNotches: { z1: number; z2: number; x2: number }[] = [];
      const rightNotches: { z1: number; z2: number; x1: number }[] = [];
      const interiorHoles: ResolvedCutoutBox[] = [];

      for (const c of storyCuts) {
        if (c.isCircular) {
          interiorHoles.push(c);
          continue;
        }
        const edgeCount =
          (c.touchesFront ? 1 : 0) +
          (c.touchesRear ? 1 : 0) +
          (c.touchesLeft ? 1 : 0) +
          (c.touchesRight ? 1 : 0);
        const wr = getWorldCutRect(c);
        if (edgeCount === 1) {
          if (c.touchesFront) {
            frontNotches.push({
              x1: Math.max(-halfDeckX + 0.04, wr.ox1),
              x2: Math.min(halfDeckX - 0.04, wr.ox2),
              sy2: Math.min(halfDeckZ - 0.04, -wr.oz1),
            });
          } else if (c.touchesRear) {
            rearNotches.push({
              x1: Math.max(-halfDeckX + 0.04, wr.ox1),
              x2: Math.min(halfDeckX - 0.04, wr.ox2),
              sy1: Math.max(-halfDeckZ + 0.04, -wr.oz2),
            });
          } else if (c.touchesLeft) {
            leftNotches.push({
              z1: Math.max(-halfDeckZ + 0.04, wr.oz1),
              z2: Math.min(halfDeckZ - 0.04, wr.oz2),
              x2: Math.min(halfDeckX - 0.04, wr.ox2),
            });
          } else if (c.touchesRight) {
            rightNotches.push({
              z1: Math.max(-halfDeckZ + 0.04, wr.oz1),
              z2: Math.min(halfDeckZ - 0.04, wr.oz2),
              x1: Math.max(-halfDeckX + 0.04, wr.ox1),
            });
          }
        } else {
          interiorHoles.push(c);
        }
      }

      frontNotches.sort((a, b) => a.x1 - b.x1);
      rightNotches.sort((a, b) => b.z2 - a.z2); // descending worldZ => ascending shapeY (-z)
      rearNotches.sort((a, b) => b.x2 - a.x2); // descending worldX
      leftNotches.sort((a, b) => a.z1 - b.z1); // ascending worldZ => descending shapeY (-z)

      shape.moveTo(-halfDeckX, -halfDeckZ);
      let lastFrontX = -halfDeckX;
      for (const n of frontNotches) {
        if (n.x1 > lastFrontX + 0.02 && n.x2 > n.x1 + 0.04) {
          shape.lineTo(n.x1, -halfDeckZ);
          shape.lineTo(n.x1, n.sy2);
          shape.lineTo(n.x2, n.sy2);
          shape.lineTo(n.x2, -halfDeckZ);
          lastFrontX = n.x2;
        }
      }
      shape.lineTo(halfDeckX, -halfDeckZ);

      let lastRightY = -halfDeckZ;
      for (const n of rightNotches) {
        const syA = -n.z2;
        const syB = -n.z1;
        if (syA > lastRightY + 0.02 && syB > syA + 0.04) {
          shape.lineTo(halfDeckX, syA);
          shape.lineTo(n.x1, syA);
          shape.lineTo(n.x1, syB);
          shape.lineTo(halfDeckX, syB);
          lastRightY = syB;
        }
      }
      shape.lineTo(halfDeckX, halfDeckZ);

      let lastRearX = halfDeckX;
      for (const n of rearNotches) {
        if (n.x2 < lastRearX - 0.02 && n.x2 > n.x1 + 0.04) {
          shape.lineTo(n.x2, halfDeckZ);
          shape.lineTo(n.x2, n.sy1);
          shape.lineTo(n.x1, n.sy1);
          shape.lineTo(n.x1, halfDeckZ);
          lastRearX = n.x1;
        }
      }
      shape.lineTo(-halfDeckX, halfDeckZ);

      let lastLeftY = halfDeckZ;
      for (const n of leftNotches) {
        const syB = -n.z1;
        const syA = -n.z2;
        if (syB < lastLeftY - 0.02 && syB > syA + 0.04) {
          shape.lineTo(-halfDeckX, syB);
          shape.lineTo(n.x2, syB);
          shape.lineTo(n.x2, syA);
          shape.lineTo(-halfDeckX, syA);
          lastLeftY = syA;
        }
      }
      shape.closePath();

      for (const c of interiorHoles) {
        const wr = getWorldCutRect(c);
        if (c.isCircular) {
          const cxClamped = THREE.MathUtils.clamp(wr.wx, -halfDeckX + c.radius + 0.04, halfDeckX - c.radius - 0.04);
          const czClamped = THREE.MathUtils.clamp(wr.wz, -halfDeckZ + c.radius + 0.04, halfDeckZ - c.radius - 0.04);
          const hole = new THREE.Path();
          hole.absarc(cxClamped, -czClamped, c.radius, 0, Math.PI * 2, true);
          shape.holes.push(hole);
        } else {
          const hx1 = Math.max(-halfDeckX + 0.04, wr.ox1);
          const hx2 = Math.min(halfDeckX - 0.04, wr.ox2);
          const hy1 = Math.max(-halfDeckZ + 0.04, -wr.oz2);
          const hy2 = Math.min(halfDeckZ - 0.04, -wr.oz1);
          if (hx2 - hx1 > 0.08 && hy2 - hy1 > 0.08) {
            const hole = new THREE.Path();
            hole.moveTo(hx1, hy1);
            hole.lineTo(hx1, hy2);
            hole.lineTo(hx2, hy2);
            hole.lineTo(hx2, hy1);
            hole.closePath();
            shape.holes.push(hole);
          }
        }
      }

      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: deckThickness,
        bevelEnabled: false,
        curveSegments: 32,
      });
      geo.rotateX(-Math.PI / 2);
      return geo;
    };

    const iShape = createIBeamShape(
      beamD,
      beamW,
      Math.max(0.012, beamSec.webThickness / 1000),
      Math.max(0.016, beamSec.flangeThickness / 1000)
    );

    // Floor Stringers & Sloped Tread Plate Setup
    const fsc = inputs.floorStringerConfig;
    const floorSlopeEnabled = !!fsc?.enabled;
    const floorAngleDeg = floorSlopeEnabled ? Math.max(0, Math.min(25, fsc?.floorAngleDeg ?? 5)) : 0;
    const floorAngleRad = (floorAngleDeg * Math.PI) / 180;
    const slopeDir = fsc?.slopeDirection || 'up_right';
    const isSlopeAlongX = slopeDir === 'up_right' || slopeDir === 'up_left';
    const floorRise = floorSlopeEnabled ? results.floorSlopeRiseMeters || 0 : 0;
    const stringerType = fsc?.stringerType || 'plate_thickness';
    const stringerSec =
      allSections.find((s) => s.id === fsc?.stringerSectionId) ||
      STANDARD_SECTIONS.find((s) => s.id === 'rhs-200-100-6') ||
      STANDARD_SECTIONS[9] ||
      beamSec;
    const strPlateThickM = Math.max(0.012, Math.min(0.05, (fsc?.stringerThicknessMm ?? 6) / 1000));
    const strPlateDepthM = Math.max(0.06, Math.min(0.28, (fsc?.stringerDepthMm ?? 150) / 1000));
    const strPlateFlangeM = Math.max(0, Math.min(0.14, (fsc?.stringerFlangeMm ?? 0) / 1000));
    const stringerH = floorSlopeEnabled
      ? stringerType === 'plate_thickness'
        ? Math.max(0.06, Math.min(0.22, strPlateDepthM * 0.72))
        : Math.max(0.06, Math.min(0.18, (stringerSec.depth / 1000) * 0.65))
      : 0;
    const stringerWebW =
      stringerType === 'plate_thickness'
        ? strPlateThickM
        : Math.max(0.035, Math.min(0.14, stringerSec.width / 1000));

    // Dual X & Z Top Frame Supporting Box Section Profiles & Colors
    const xSupEnabled = !!results.xSupportEnabled;
    const zSupEnabled = !!results.zSupportEnabled;
    const xBoxW = Math.max(0.035, Math.min(0.26, (results.xSupportWidthMm || 60) / 1000));
    const xBoxH = Math.max(0.035, Math.min(0.28, (results.xSupportDepthMm || 60) / 1000));
    const zBoxW = Math.max(0.035, Math.min(0.26, (results.zSupportWidthMm || 60) / 1000));
    const zBoxH = Math.max(0.035, Math.min(0.28, (results.zSupportDepthMm || 60) / 1000));
    const boxW = Math.max(xBoxW, zBoxW);
    const boxH = Math.max(xBoxH, zBoxH);

    const makeBoxSupportMat = (util: number, altTint = false) => {
      const color = showWeldHeatMap
        ? altTint
          ? 0x1e293b
          : 0x293548
        : showStressColor
        ? util > 1.0
          ? 0xef4444
          : util > 0.78
          ? 0xf59e0b
          : 0x0284c7
        : isStainless
        ? altTint
          ? 0x94a3b8
          : 0xcbd5e1
        : altTint
        ? 0x64748b
        : 0x475569;
      return new THREE.MeshStandardMaterial({
        color,
        metalness: isStainless ? 0.85 : 0.65,
        roughness: 0.36,
        wireframe: wireframeMode,
      });
    };
    const xBoxSupportMat = makeBoxSupportMat(results.xSupportUtilization ?? results.boxSupportUtilization, false);
    const zBoxSupportMat = makeBoxSupportMat(results.zSupportUtilization ?? results.boxSupportUtilization, xSupEnabled);
    const boxSupportMat = zSupEnabled ? zBoxSupportMat : xBoxSupportMat;

    const addSlopedStringer = (p1: THREE.Vector3, p2: THREE.Vector3, depthM: number, widthM: number, mat: THREE.Material) => {
      const dir = new THREE.Vector3().subVectors(p2, p1);
      const len = dir.length();
      if (len < 0.02) return;
      const xAxis = dir.clone().normalize();
      const worldUp = new THREE.Vector3(0, 1, 0);
      const zAxis = new THREE.Vector3().crossVectors(xAxis, worldUp).normalize();
      if (zAxis.lengthSq() < 0.001) zAxis.set(0, 0, 1);
      const yAxis = new THREE.Vector3().crossVectors(zAxis, xAxis).normalize();
      const rotMat = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);

      const webGeo = new THREE.BoxGeometry(len, depthM, widthM);
      const webMesh = new THREE.Mesh(webGeo, mat);
      webMesh.position.copy(p1).addScaledVector(dir, 0.5);
      webMesh.quaternion.setFromRotationMatrix(rotMat);
      webMesh.castShadow = true;
      webMesh.receiveShadow = true;
      platformGroup.add(webMesh);

      if (stringerType === 'plate_thickness' && strPlateFlangeM > widthM * 1.15) {
        const flThick = Math.min(0.022, widthM * 1.1);
        const topFl = new THREE.Mesh(new THREE.BoxGeometry(len, flThick, strPlateFlangeM), mat);
        topFl.position.copy(p1).addScaledVector(dir, 0.5).addScaledVector(yAxis, depthM * 0.5 - flThick * 0.5);
        topFl.quaternion.setFromRotationMatrix(rotMat);
        platformGroup.add(topFl);
      }
    };

    const getFloorDeltaY = (wx: number, wz: number): number => {
      if (!floorSlopeEnabled || floorRise <= 0.0001) return 0;
      if (slopeDir === 'up_right') {
        return THREE.MathUtils.clamp((wx + Lx / 2) / Lx, 0, 1) * floorRise;
      }
      if (slopeDir === 'up_left') {
        return THREE.MathUtils.clamp((Lx / 2 - wx) / Lx, 0, 1) * floorRise;
      }
      if (slopeDir === 'up_front') {
        return THREE.MathUtils.clamp((wz + Dz / 2) / Dz, 0, 1) * floorRise;
      }
      return THREE.MathUtils.clamp((Dz / 2 - wz) / Dz, 0, 1) * floorRise;
    };

    // Helper for perimeter, landing, stair & cutout guardrails (tubular stanchions + base collars + joint spheres)
    const hrH = Math.max(0.9, inputs.handrailHeightMeters || 1.1);
    const railBaseCollarGeo = new THREE.CylinderGeometry(0.036, 0.036, 0.014, 10);
    const railJointSphereGeo = new THREE.SphereGeometry(0.025, 10, 8);
    const addRailSegment3D = (
      x1: number,
      y1: number,
      z1: number,
      x2: number,
      y2: number,
      z2: number,
      includeToe = true
    ) => {
      const len = Math.hypot(x2 - x1, y2 - y1, z2 - z1);
      if (len < 0.06) return;
      const postCount = Math.max(2, Math.ceil(len / 1.25) + 1);
      for (let p = 0; p < postCount; p++) {
        const t = p / (postCount - 1);
        const px = x1 + (x2 - x1) * t;
        const py = y1 + (y2 - y1) * t;
        const pz = z1 + (z2 - z1) * t;
        addBar(new THREE.Vector3(px, py, pz), new THREE.Vector3(px, py + hrH, pz), 0.021, railYellowMat, true);

        const collar = new THREE.Mesh(railBaseCollarGeo, darkSteelMat);
        collar.position.set(px, py + 0.007, pz);
        platformGroup.add(collar);

        if (p === 0 || p === postCount - 1) {
          const topKnob = new THREE.Mesh(railJointSphereGeo, railYellowMat);
          topKnob.position.set(px, py + hrH, pz);
          platformGroup.add(topKnob);
          const midKnob = new THREE.Mesh(railJointSphereGeo, railYellowMat);
          midKnob.scale.setScalar(0.78);
          midKnob.position.set(px, py + hrH * 0.5, pz);
          platformGroup.add(midKnob);
        }
      }
      addBar(new THREE.Vector3(x1, y1 + hrH, z1), new THREE.Vector3(x2, y2 + hrH, z2), 0.023, railYellowMat, true);
      addBar(new THREE.Vector3(x1, y1 + hrH * 0.5, z1), new THREE.Vector3(x2, y2 + hrH * 0.5, z2), 0.017, railYellowMat, true);

      if (includeToe && Math.abs(y2 - y1) < 0.15) {
        const pToe1 = new THREE.Vector3(x1, y1 + 0.065, z1);
        const pToe2 = new THREE.Vector3(x2, y2 + 0.065, z2);
        const toeVec = new THREE.Vector3().subVectors(pToe2, pToe1);
        const horizLen = toeVec.length();
        if (horizLen > 0.05) {
          const toeGeo = new THREE.BoxGeometry(horizLen, 0.11, 0.014);
          const toe = new THREE.Mesh(toeGeo, railYellowMat);
          toe.position.copy(pToe1).addScaledVector(toeVec, 0.5);
          toe.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), toeVec.clone().normalize());
          platformGroup.add(toe);
        }
      }
    };

    const addRailSegmentAtY = (x1: number, z1: number, x2: number, z2: number, yBase: number, includeToe = true) => {
      addRailSegment3D(x1, yBase, z1, x2, yBase, z2, includeToe);
    };

    const addTiltedStairStringer = (
      botPt: THREE.Vector3,
      topPt: THREE.Vector3,
      depthM = 0.19,
      thickM = 0.042,
      mat: THREE.Material = darkSteelMat
    ) => {
      const dir = new THREE.Vector3().subVectors(topPt, botPt);
      const len = dir.length();
      if (len < 0.05) return;
      const xAxis = dir.clone().normalize();
      const worldUp = new THREE.Vector3(0, 1, 0);
      const zAxis = new THREE.Vector3().crossVectors(xAxis, worldUp).normalize();
      if (zAxis.lengthSq() < 0.001) zAxis.set(0, 0, 1);
      const yAxis = new THREE.Vector3().crossVectors(zAxis, xAxis).normalize();
      const rotMat = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);

      const webMesh = new THREE.Mesh(new THREE.BoxGeometry(len, depthM, thickM), mat);
      webMesh.position.copy(botPt).addScaledVector(dir, 0.5).addScaledVector(yAxis, -depthM * 0.15);
      webMesh.quaternion.setFromRotationMatrix(rotMat);
      webMesh.castShadow = true;
      webMesh.receiveShadow = true;
      platformGroup.add(webMesh);
    };

    const addStairFlight3D = (
      startTopX: number,
      startTopZ: number,
      yTop: number,
      botX: number,
      botZ: number,
      yBot: number,
      flightWidth: number,
      stepCount: number,
      addGroundFootPad: boolean
    ) => {
      const dx = botX - startTopX;
      const dz = botZ - startTopZ;
      const runLen = Math.hypot(dx, dz) || 1;
      const dirX = dx / runLen; // points downhill from top -> bottom
      const dirZ = dz / runLen;
      const perpX = -dirZ;
      const perpZ = dirX;
      const flightYaw = -Math.atan2(dirZ, dirX);

      // Twin sloped steel stringer channels flanking the treads
      [-flightWidth / 2, flightWidth / 2].forEach((offset) => {
        const topPt = new THREE.Vector3(startTopX + perpX * offset, yTop - 0.03, startTopZ + perpZ * offset);
        const botPt = new THREE.Vector3(botX + perpX * offset, yBot, botZ + perpZ * offset);
        addTiltedStairStringer(botPt, topPt, 0.19, 0.042, darkSteelMat);

        if (addGroundFootPad) {
          const footPad = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.03, 0.18), darkSteelMat);
          footPad.position.set(botPt.x, 0.015, botPt.z);
          platformGroup.add(footPad);
        }
      });

      // Individual inset treads with safety nosing lip
      const treadDepth = Math.max(0.20, Math.min(0.32, (results.stairStepGoingMm / 1000) * 1.04));
      const innerW = Math.max(0.3, flightWidth - 0.045);
      const treadGeo = new THREE.BoxGeometry(treadDepth, 0.032, innerW);
      const nosingGeo = new THREE.BoxGeometry(0.026, 0.012, innerW - 0.01);

      for (let s = 1; s <= stepCount; s++) {
        const frac = (s - 0.5) / stepCount;
        const tx = startTopX + dirX * runLen * frac;
        const tz = startTopZ + dirZ * runLen * frac;
        const ty = yBot + (yTop - yBot) * (1 - frac);
        const tread = new THREE.Mesh(treadGeo, deckMat);
        tread.position.set(tx, ty, tz);
        tread.rotation.y = flightYaw;
        tread.castShadow = true;
        tread.receiveShadow = true;
        platformGroup.add(tread);

        const nosing = new THREE.Mesh(nosingGeo, railYellowMat);
        nosing.position.set(
          tx + dirX * (treadDepth * 0.5 - 0.014),
          ty + 0.018,
          tz + dirZ * (treadDepth * 0.5 - 0.014)
        );
        nosing.rotation.y = flightYaw;
        platformGroup.add(nosing);
      }

      // Inclined stair handrails & knee-rails with end stanchions + elbow spheres
      if (inputs.includeHandrails) {
        [-flightWidth / 2, flightWidth / 2].forEach((offset) => {
          addRailSegment3D(
            botX + perpX * offset,
            yBot,
            botZ + perpZ * offset,
            startTopX + perpX * offset,
            yTop,
            startTopZ + perpZ * offset,
            false
          );
        });
      }
    };

    const addCircularCutoutRailsAtY = (cx: number, cz: number, r: number, yBase: number) => {
      const postCount = Math.max(6, Math.ceil((2 * Math.PI * r) / 0.9));
      for (let i = 0; i < postCount; i++) {
        const ang = (i / postCount) * Math.PI * 2;
        const px = cx + Math.cos(ang) * r;
        const pz = cz + Math.sin(ang) * r;
        addBar(new THREE.Vector3(px, yBase, pz), new THREE.Vector3(px, yBase + hrH, pz), 0.02, railYellowMat, true);
      }
      const topRing = new THREE.Mesh(new THREE.TorusGeometry(r, 0.022, 10, 36), railYellowMat);
      topRing.rotation.x = Math.PI / 2;
      topRing.position.set(cx, yBase + hrH, cz);
      platformGroup.add(topRing);

      const midRing = new THREE.Mesh(new THREE.TorusGeometry(r, 0.016, 10, 36), railYellowMat);
      midRing.rotation.x = Math.PI / 2;
      midRing.position.set(cx, yBase + hrH * 0.5, cz);
      platformGroup.add(midRing);

      const toeRing = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.12, 32, 1, true), railYellowMat);
      toeRing.position.set(cx, yBase + 0.06, cz);
      platformGroup.add(toeRing);
    };

    // Edge basis vectors for Stairway & Optional Top Landing
    const rawStairW = Math.max(0.6, Math.min(1.8, inputs.stairWidthMeters || 1.0));
    const edgeLen =
      inputs.stairPlacement === 'front_side' || inputs.stairPlacement === 'rear_side' ? Lx : Dz;
    const stairW = Math.min(rawStairW, Math.max(0.6, edgeLen - 0.08));
    const stairRun = results.stairHorizontalRunMeters;
    const nSteps = results.stairNumberOfSteps;

    let uDirX = 1;
    let uDirZ = 0;
    let nDirX = 0;
    let nDirZ = 1;
    let gateBaseX = 0;
    let gateBaseZ = Dz / 2 + colW / 2;

    if (inputs.stairPlacement === 'front_side') {
      uDirX = 1;
      uDirZ = 0;
      nDirX = 0;
      nDirZ = 1;
      gateBaseX = 0;
      gateBaseZ = Dz / 2 + colW / 2;
    } else if (inputs.stairPlacement === 'rear_side') {
      uDirX = 1;
      uDirZ = 0;
      nDirX = 0;
      nDirZ = -1;
      gateBaseX = 0;
      gateBaseZ = -Dz / 2 - colW / 2;
    } else if (inputs.stairPlacement === 'left_end') {
      uDirX = 0;
      uDirZ = 1;
      nDirX = -1;
      nDirZ = 0;
      gateBaseX = -Lx / 2 - colW / 2;
      gateBaseZ = 0;
    } else {
      uDirX = 0;
      uDirZ = 1;
      nDirX = 1;
      nDirZ = 0;
      gateBaseX = Lx / 2 + colW / 2;
      gateBaseZ = 0;
    }

    const align = inputs.stairEdgeAlignment || 'center';
    const hasLanding = !!inputs.includeTopLanding;
    const flightDir = hasLanding ? inputs.stairFlightDirection || 'straight' : 'straight';
    const landD = hasLanding
      ? results.effectiveLandingDepthMeters || Math.max(flightDir !== 'straight' ? stairW + 0.45 : 1.0, stairW)
      : 0;
    const landW = hasLanding
      ? Math.min(edgeLen, Math.max(stairW, results.effectiveLandingWidthMeters || stairW))
      : stairW;

    const gateSpan = hasLanding ? landW : stairW;
    const maxOffset = Math.max(0, edgeLen / 2 - gateSpan / 2);
    const edgeOffset =
      align === 'start' ? -maxOffset : align === 'end' ? maxOffset : 0;

    const gateCenterX = gateBaseX + uDirX * edgeOffset;
    const gateCenterZ = gateBaseZ + uDirZ * edgeOffset;

    // Resolve served stories & unified multi-level stair routing before story deck loop
    const servedStories = resolveServedStories(storiesCount, inputs.stairServedStories);
    const stairMaxServedStory = Math.max(...servedStories);
    const activeMultiStairStyle: MultiLevelStairStyle =
      stairMaxServedStory > 1 ? inputs.stairMultiLevelMode || 'wrap_around' : 'straight_continuous';
    const wrapDir = inputs.stairWrapDirection || 'ccw';
    const railHalfX = halfDeckX - 0.03;
    const railHalfZ = halfDeckZ - 0.03;
    const storyDeckGates: Record<number, { side: StairPlacement; gMin: number; gMax: number }[]> = {};
    const addDeckGate = (sNum: number, side: StairPlacement, uA: number, uB: number) => {
      if (!servedStories.includes(sNum)) return;
      const gMin = Math.min(uA, uB);
      const gMax = Math.max(uA, uB);
      if (gMax - gMin < 0.25) return;
      if (!storyDeckGates[sNum]) storyDeckGates[sNum] = [];
      storyDeckGates[sNum].push({ side, gMin, gMax });
    };

    // Helper to draw a supported exterior steel landing box + columns + baseplates
    const addLandingSupportColumn = (lx: number, lz: number, topBeamY: number) => {
      const colH = Math.max(0.15, topBeamY - baseOffsetY);
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.09, colH, 0.09), colMat);
      col.position.set(lx, baseOffsetY + colH / 2, lz);
      col.castShadow = true;
      col.receiveShadow = true;
      platformGroup.add(col);
      if (inputs.baseSupportType === 'heavy_duty_castors') {
        const w = new THREE.Mesh(wheelGeo, darkSteelMat);
        w.position.set(lx, 0.095, lz);
        platformGroup.add(w);
        const f = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.10, 0.11), railYellowMat);
        f.position.set(lx, 0.15, lz);
        platformGroup.add(f);
      } else {
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.03, 0.20), darkSteelMat);
        p.position.set(lx, 0.015, lz);
        platformGroup.add(p);
      }
    };

    const addRectSteelLanding = (
      xMin: number,
      xMax: number,
      zMin: number,
      zMax: number,
      deckTopY: number
    ) => {
      const sizeX = Math.max(0.15, xMax - xMin);
      const sizeZ = Math.max(0.15, zMax - zMin);
      const cx = (xMin + xMax) / 2;
      const cz = (zMin + zMax) / 2;
      const beamTopY = deckTopY - deckThickness;
      const lDeck = new THREE.Mesh(new THREE.BoxGeometry(sizeX, deckThickness, sizeZ), deckMat);
      lDeck.position.set(cx, beamTopY + deckThickness / 2, cz);
      lDeck.castShadow = true;
      lDeck.receiveShadow = true;
      platformGroup.add(lDeck);

      const subH = Math.min(beamD * 0.68, 0.16);
      const subY = beamTopY - subH / 2;
      const ix1 = xMin + 0.035;
      const ix2 = xMax - 0.035;
      const iz1 = zMin + 0.035;
      const iz2 = zMax - 0.035;
      addBar(new THREE.Vector3(ix1, subY, iz1), new THREE.Vector3(ix2, subY, iz1), subH * 0.48, darkSteelMat, false);
      addBar(new THREE.Vector3(ix1, subY, iz2), new THREE.Vector3(ix2, subY, iz2), subH * 0.48, darkSteelMat, false);
      addBar(new THREE.Vector3(ix1, subY, iz1), new THREE.Vector3(ix1, subY, iz2), subH * 0.48, darkSteelMat, false);
      addBar(new THREE.Vector3(ix2, subY, iz1), new THREE.Vector3(ix2, subY, iz2), subH * 0.48, darkSteelMat, false);
      return { beamTopY };
    };

    // Pre-register deck gates when single-story OR multi-level staircase is active
    if (stairMaxServedStory === 1) {
      addDeckGate(1, inputs.stairPlacement, edgeOffset - gateSpan / 2, edgeOffset + gateSpan / 2);
    }

    // 2. Build Multi-Story Platform Levels (Beams, Dual X/Z Supports, Stringers, Angled Tread Plate Decks, Multi-Cutouts & Guardrails)
    for (let story = 1; story <= storiesCount; story++) {
      const storyBeamTopY = story * Hy;
      const storyBeamCenterY = storyBeamTopY - beamD / 2;
      const attachEdgeDeltaY = floorSlopeEnabled ? stringerH + getFloorDeltaY(gateCenterX, gateCenterZ) : 0;
      const storyDeckTopY = storyBeamTopY + deckThickness + attachEdgeDeltaY;
      const attachBeamTopY = storyDeckTopY - deckThickness;
      const prevFloorY = story === 1 ? 0.04 : (story - 1) * Hy + deckThickness + attachEdgeDeltaY;

      const storyCutouts = allResolvedCutouts.filter((c) => c.breachedStories.includes(story));
      const storyCutRects = storyCutouts.map((c) => ({ c, wr: getWorldCutRect(c) }));
      const isHollowMainBeam = beamSec.category === 'SHS' || beamSec.category === 'RHS' || beamSec.category === 'CHS';

      const addMainBeamSegmentX = (xStart: number, xEnd: number, zPos: number) => {
        const segLen = xEnd - xStart;
        if (segLen < 0.08) return;
        if (isHollowMainBeam) {
          const mesh = new THREE.Mesh(new THREE.BoxGeometry(segLen, beamD, beamW), beamMat);
          mesh.position.set((xStart + xEnd) / 2, storyBeamCenterY, zPos);
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          platformGroup.add(mesh);
        } else {
          const geo = new THREE.ExtrudeGeometry(iShape, { depth: segLen, bevelEnabled: false, steps: 1 });
          geo.rotateY(Math.PI / 2);
          geo.translate(xStart, storyBeamCenterY, zPos);
          const mesh = new THREE.Mesh(geo, beamMat);
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          platformGroup.add(mesh);
        }
      };

      const addEndBeamSegmentZ = (zStart: number, zEnd: number, xPos: number) => {
        const segLen = zEnd - zStart;
        if (segLen < 0.08) return;
        const endMesh = new THREE.Mesh(new THREE.BoxGeometry(beamW * 0.9, beamD * 0.95, segLen), isHollowMainBeam ? beamMat : darkSteelMat);
        endMesh.position.set(xPos, storyBeamCenterY, (zStart + zEnd) / 2);
        endMesh.castShadow = true;
        endMesh.receiveShadow = true;
        platformGroup.add(endMesh);
      };

      const addArbitraryBeam = (
        x1: number,
        z1: number,
        x2: number,
        z2: number,
        yCenter: number,
        w: number,
        h: number,
        mat: THREE.Material
      ) => {
        const dx = x2 - x1;
        const dz = z2 - z1;
        const len = Math.hypot(dx, dz);
        if (len < 0.05) return;
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(len, h, w), mat);
        mesh.position.set((x1 + x2) / 2, yCenter, (z1 + z2) / 2);
        mesh.rotation.y = -Math.atan2(dz, dx);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        platformGroup.add(mesh);
      };

      if (isCustomDrawnPoly && drawnPts) {
        for (let i = 0; i < drawnPts.length; i++) {
          const a = drawnPts[i];
          const b = drawnPts[(i + 1) % drawnPts.length];
          addArbitraryBeam(
            toDrawnWX(a.x),
            toDrawnWZ(a.z),
            toDrawnWX(b.x),
            toDrawnWZ(b.z),
            storyBeamCenterY,
            beamW,
            beamD,
            beamMat
          );
        }
      } else {
        // Longitudinal Front & Rear Main Beams (trimmed cleanly against edge cutouts on this story)
        const rearBeamGaps = storyCutRects.filter(({ c }) => c.touchesRear).map(({ wr }): [number, number] => [wr.bx1, wr.bx2]);
        subtractIntervals(-Lx / 2, Lx / 2, rearBeamGaps).forEach(([x0, x1]) => addMainBeamSegmentX(x0, x1, -Dz / 2));

        const frontBeamGaps = storyCutRects.filter(({ c }) => c.touchesFront).map(({ wr }): [number, number] => [wr.bx1, wr.bx2]);
        subtractIntervals(-Lx / 2, Lx / 2, frontBeamGaps).forEach(([x0, x1]) => addMainBeamSegmentX(x0, x1, Dz / 2));

        // End Crossbeams (trimmed cleanly against edge cutouts on this story)
        const leftBeamGaps = storyCutRects.filter(({ c }) => c.touchesLeft).map(({ wr }): [number, number] => [wr.bz1, wr.bz2]);
        subtractIntervals(-Dz / 2, Dz / 2, leftBeamGaps).forEach(([z0, z1]) => addEndBeamSegmentZ(z0, z1, -Lx / 2));

        const rightBeamGaps = storyCutRects.filter(({ c }) => c.touchesRight).map(({ wr }): [number, number] => [wr.bz1, wr.bz2]);
        subtractIntervals(-Dz / 2, Dz / 2, rightBeamGaps).forEach(([z0, z1]) => addEndBeamSegmentZ(z0, z1, Lx / 2));
      }

      // Dual X & Z Top Frame Supporting Box Sections (trimmed around all cutouts active on this story)
      const resolvedZPositions = results.resolvedZSupportPositionsMeters || [];
      const resolvedXPositions = results.resolvedXSupportPositionsMeters || [];
      const zBoxCenterY = storyBeamTopY - zBoxH / 2;
      const xBoxCenterY = storyBeamTopY - xBoxH / 2 - (zSupEnabled && Math.abs(xBoxH - zBoxH) < 0.01 ? 0.002 : 0);

      if (!isCustomDrawnPoly && zSupEnabled) {
        resolvedZPositions.forEach((pos) => {
          const jx = -Lx / 2 + pos;
          if (storyCutRects.some(({ wr }) => Math.abs(jx - wr.bx1) < 0.06 || Math.abs(jx - wr.bx2) < 0.06)) {
            return;
          }
          const zGaps = storyCutRects
            .filter(({ wr }) => jx > wr.bx1 + 0.04 && jx < wr.bx2 - 0.04)
            .map(({ wr }): [number, number] => [wr.bz1, wr.bz2]);
          subtractIntervals(-Dz / 2 + 0.01, Dz / 2 - 0.01, zGaps).forEach(([z0, z1]) => {
            const segLen = z1 - z0;
            const bMesh = new THREE.Mesh(new THREE.BoxGeometry(zBoxW, zBoxH, segLen), zBoxSupportMat);
            bMesh.position.set(jx, zBoxCenterY, (z0 + z1) / 2);
            bMesh.castShadow = true;
            bMesh.receiveShadow = true;
            platformGroup.add(bMesh);
          });
        });
      }

      if (!isCustomDrawnPoly && xSupEnabled) {
        resolvedXPositions.forEach((pos) => {
          const jz = -Dz / 2 + pos;
          if (storyCutRects.some(({ wr }) => Math.abs(jz - wr.bz1) < 0.06 || Math.abs(jz - wr.bz2) < 0.06)) {
            return;
          }
          const xGaps = storyCutRects
            .filter(({ wr }) => jz > wr.bz1 + 0.04 && jz < wr.bz2 - 0.04)
            .map(({ wr }): [number, number] => [wr.bx1, wr.bx2]);
          subtractIntervals(-Lx / 2 + 0.01, Lx / 2 - 0.01, xGaps).forEach(([x0, x1]) => {
            const segLen = x1 - x0;
            const bMesh = new THREE.Mesh(new THREE.BoxGeometry(segLen, xBoxH, xBoxW), xBoxSupportMat);
            bMesh.position.set((x0 + x1) / 2, xBoxCenterY, jz);
            bMesh.castShadow = true;
            bMesh.receiveShadow = true;
            platformGroup.add(bMesh);
          });
        });
      }

      // Any custom drawn cross members (all when polygon is custom, or diagonal ones on rectangles)
      if (inputs.drawnTopFrame?.enabled && (inputs.drawnTopFrame.crossMembers || []).length > 0) {
        inputs.drawnTopFrame.crossMembers.forEach((cm) => {
          const dx = Math.abs(cm.x2 - cm.x1);
          const dz = Math.abs(cm.z2 - cm.z1);
          const isAxisAligned = dx <= 0.35 || dz <= 0.35;
          if (isCustomDrawnPoly || !isAxisAligned) {
            addArbitraryBeam(
              toDrawnWX(cm.x1),
              toDrawnWZ(cm.z1),
              toDrawnWX(cm.x2),
              toDrawnWZ(cm.z2),
              zBoxCenterY,
              boxW,
              boxH,
              boxSupportMat
            );
          }
        });
      }

      // Modular Bolted Flange Plate Splices along X & Z sections (per story)
      const modSplice = results.modularSplitResult;
      const modCfg = inputs.modularSplitConfig;
      if (modSplice?.enabled && modCfg && (modSplice.spliceCountX > 0 || modSplice.spliceCountZ > 0)) {
        const spliceMat = new THREE.MeshPhysicalMaterial({
          color: modSplice.isSplicePass ? 0xe2e8f0 : 0xef4444,
          metalness: 0.88,
          roughness: 0.25,
          wireframe: wireframeMode,
        });
        const gasketMat = new THREE.MeshStandardMaterial({
          color: 0x0f172a,
          metalness: 0.2,
          roughness: 0.8,
        });
        const boltHeadMat = new THREE.MeshStandardMaterial({
          color: 0xf59e0b,
          metalness: 0.82,
          roughness: 0.22,
        });
        const fPlateW = Math.max(0.11, Math.min(0.45, (modCfg.plateWidthMm || 200) / 1000));
        const fPlateH = Math.max(0.11, Math.min(0.45, (modCfg.plateHeightMm || 200) / 1000));
        const fPlateT = Math.max(0.01, Math.min(0.036, (modCfg.plateThicknessMm || 12) / 1000));
        const boltsCount = Math.max(2, Math.min(8, Math.round(modCfg.boltsPerFlange || 4)));

        const addBoltedFlangeSpliceAssembly = (
          wx: number,
          wy: number,
          wz: number,
          axis: 'x' | 'z',
          memberW: number,
          memberH: number
        ) => {
          const pW = Math.max(memberW + 0.06, fPlateW);
          const pH = Math.max(memberH + 0.06, fPlateH);
          const gap = 0.005;
          const halfPairOff = gap / 2 + fPlateT / 2;

          if (axis === 'x') {
            const pGeo = new THREE.BoxGeometry(fPlateT, pH, pW);
            const pLeft = new THREE.Mesh(pGeo, spliceMat);
            pLeft.position.set(wx - halfPairOff, wy, wz);
            pLeft.castShadow = true;
            platformGroup.add(pLeft);

            const pRight = new THREE.Mesh(pGeo, spliceMat);
            pRight.position.set(wx + halfPairOff, wy, wz);
            pRight.castShadow = true;
            platformGroup.add(pRight);

            const gasket = new THREE.Mesh(new THREE.BoxGeometry(gap, pH * 0.96, pW * 0.96), gasketMat);
            gasket.position.set(wx, wy, wz);
            platformGroup.add(gasket);

            const offY = pH * 0.34;
            const offZ = pW * 0.34;
            const boltOffsets: [number, number][] =
              boltsCount <= 2
                ? [[offY, 0], [-offY, 0]]
                : boltsCount <= 4
                ? [[offY, -offZ], [offY, offZ], [-offY, -offZ], [-offY, offZ]]
                : boltsCount <= 6
                ? [[offY, -offZ], [offY, offZ], [0, -offZ], [0, offZ], [-offY, -offZ], [-offY, offZ]]
                : [[offY, -offZ], [offY, offZ], [offY * 0.33, -offZ], [offY * 0.33, offZ], [-offY * 0.33, -offZ], [-offY * 0.33, offZ], [-offY, -offZ], [-offY, offZ]];
            const boltLen = 2 * fPlateT + gap + 0.022;
            const boltGeo = new THREE.CylinderGeometry(0.011, 0.011, boltLen, 6);
            boltGeo.rotateZ(Math.PI / 2);
            boltOffsets.forEach(([dy, dz]) => {
              const bMesh = new THREE.Mesh(boltGeo, boltHeadMat);
              bMesh.position.set(wx, wy + dy, wz + dz);
              platformGroup.add(bMesh);
            });
          } else {
            const pGeo = new THREE.BoxGeometry(pW, pH, fPlateT);
            const pRear = new THREE.Mesh(pGeo, spliceMat);
            pRear.position.set(wx, wy, wz - halfPairOff);
            pRear.castShadow = true;
            platformGroup.add(pRear);

            const pFront = new THREE.Mesh(pGeo, spliceMat);
            pFront.position.set(wx, wy, wz + halfPairOff);
            pFront.castShadow = true;
            platformGroup.add(pFront);

            const gasket = new THREE.Mesh(new THREE.BoxGeometry(pW * 0.96, pH * 0.96, gap), gasketMat);
            gasket.position.set(wx, wy, wz);
            platformGroup.add(gasket);

            const offY = pH * 0.34;
            const offX = pW * 0.34;
            const boltOffsets: [number, number][] =
              boltsCount <= 2
                ? [[0, offY], [0, -offY]]
                : boltsCount <= 4
                ? [[-offX, offY], [offX, offY], [-offX, -offY], [offX, -offY]]
                : boltsCount <= 6
                ? [[-offX, offY], [offX, offY], [-offX, 0], [offX, 0], [-offX, -offY], [offX, -offY]]
                : [[-offX, offY], [offX, offY], [-offX, offY * 0.33], [offX, offY * 0.33], [-offX, -offY * 0.33], [offX, -offY * 0.33], [-offX, -offY], [offX, -offY]];
            const boltLen = 2 * fPlateT + gap + 0.022;
            const boltGeo = new THREE.CylinderGeometry(0.011, 0.011, boltLen, 6);
            boltGeo.rotateX(Math.PI / 2);
            boltOffsets.forEach(([dx, dy]) => {
              const bMesh = new THREE.Mesh(boltGeo, boltHeadMat);
              bMesh.position.set(wx + dx, wy + dy, wz);
              platformGroup.add(bMesh);
            });
          }
        };

        const isPointInStoryCutout = (wx: number, wz: number) =>
          storyCutRects.some(({ c, wr }) =>
            c.isCircular
              ? Math.hypot(wx - wr.wx, wz - wr.wz) < c.radius - 0.02
              : wx > wr.ox1 + 0.02 && wx < wr.ox2 - 0.02 && wz > wr.oz1 + 0.02 && wz < wr.oz2 - 0.02
          );

        modSplice.spliceStationsXMeters.forEach((sx) => {
          const wx = -Lx / 2 + sx;
          if (!isPointInStoryCutout(wx, -Dz / 2)) {
            addBoltedFlangeSpliceAssembly(wx, storyBeamCenterY, -Dz / 2, 'x', beamW, beamD);
          }
          if (!isPointInStoryCutout(wx, Dz / 2)) {
            addBoltedFlangeSpliceAssembly(wx, storyBeamCenterY, Dz / 2, 'x', beamW, beamD);
          }
          if (xSupEnabled) {
            resolvedXPositions.forEach((pos) => {
              const jz = -Dz / 2 + pos;
              if (!isPointInStoryCutout(wx, jz)) {
                addBoltedFlangeSpliceAssembly(wx, xBoxCenterY, jz, 'x', xBoxW, xBoxH);
              }
            });
          }
          // Deck split seam line across depth Z
          const seamDeck = new THREE.Mesh(
            new THREE.BoxGeometry(0.014, 0.012, Dz + colW * 0.9),
            gasketMat
          );
          seamDeck.position.set(wx, storyDeckTopY + 0.004, 0);
          platformGroup.add(seamDeck);
        });

        modSplice.spliceStationsZMeters.forEach((sz) => {
          const wz = -Dz / 2 + sz;
          if (!isPointInStoryCutout(-Lx / 2, wz)) {
            addBoltedFlangeSpliceAssembly(-Lx / 2, storyBeamCenterY, wz, 'z', beamW * 0.9, beamD * 0.95);
          }
          if (!isPointInStoryCutout(Lx / 2, wz)) {
            addBoltedFlangeSpliceAssembly(Lx / 2, storyBeamCenterY, wz, 'z', beamW * 0.9, beamD * 0.95);
          }
          if (zSupEnabled) {
            resolvedZPositions.forEach((pos) => {
              const jx = -Lx / 2 + pos;
              if (!isPointInStoryCutout(jx, wz)) {
                addBoltedFlangeSpliceAssembly(jx, zBoxCenterY, wz, 'z', zBoxW, zBoxH);
              }
            });
          }
          const seamDeckZ = new THREE.Mesh(
            new THREE.BoxGeometry(Lx + colW * 0.9, 0.012, 0.014),
            gasketMat
          );
          seamDeckZ.position.set(0, storyDeckTopY + 0.004, wz);
          platformGroup.add(seamDeckZ);
        });
      }

      // Inclined Floor Stringers & Vertical Support Stools (trimmed cleanly around all story cutouts)
      if (floorSlopeEnabled) {
        const strCount = Math.max(2, results.stringerCount || 4);
        const isInAnyCutBox = (wx: number, wz: number) =>
          storyCutRects.some(
            ({ wr }) => wx > wr.bx1 - 0.02 && wx < wr.bx2 + 0.02 && wz > wr.bz1 - 0.02 && wz < wr.bz2 + 0.02
          );

        if (isSlopeAlongX) {
          const stoolXs: number[] = [-Lx / 2 + 0.05];
          if (zSupEnabled && resolvedZPositions.length > 0) {
            resolvedZPositions.forEach((p) => stoolXs.push(-Lx / 2 + p));
          } else {
            const midStools = Math.max(1, Math.floor(Lx / 1.2));
            for (let s = 1; s < midStools; s++) stoolXs.push(-Lx / 2 + (s / midStools) * Lx);
          }
          stoolXs.push(Lx / 2 - 0.05);

          for (let k = 0; k < strCount; k++) {
            const zk = -Dz / 2 + 0.04 + (k / Math.max(1, strCount - 1)) * (Dz - 0.08);
            const xGaps = storyCutRects
              .filter(({ wr }) => zk > wr.bz1 + 0.02 && zk < wr.bz2 - 0.02)
              .map(({ wr }): [number, number] => [wr.bx1, wr.bx2]);
            subtractIntervals(-Lx / 2, Lx / 2, xGaps).forEach(([sx1, sx2]) => {
              const y1 = storyBeamTopY + stringerH * 0.5 + getFloorDeltaY(sx1, zk);
              const y2 = storyBeamTopY + stringerH * 0.5 + getFloorDeltaY(sx2, zk);
              addSlopedStringer(new THREE.Vector3(sx1, y1, zk), new THREE.Vector3(sx2, y2, zk), stringerH, stringerWebW, beamMat);
            });

            stoolXs.forEach((sx) => {
              if (isInAnyCutBox(sx, zk)) return;
              const yTop = storyBeamTopY + stringerH * 0.4 + getFloorDeltaY(sx, zk);
              if (yTop - storyBeamTopY > 0.025) {
                addBar(new THREE.Vector3(sx, storyBeamTopY, zk), new THREE.Vector3(sx, yTop, zk), 0.04, darkSteelMat, false);
              }
            });
          }
        } else {
          const stoolZs: number[] = [-Dz / 2 + 0.05];
          if (xSupEnabled && resolvedXPositions.length > 0) {
            resolvedXPositions.forEach((p) => stoolZs.push(-Dz / 2 + p));
          } else {
            const midStools = Math.max(1, Math.floor(Dz / 1.1));
            for (let s = 1; s < midStools; s++) stoolZs.push(-Dz / 2 + (s / midStools) * Dz);
          }
          stoolZs.push(Dz / 2 - 0.05);

          for (let k = 0; k < strCount; k++) {
            const xk = -Lx / 2 + 0.04 + (k / Math.max(1, strCount - 1)) * (Lx - 0.08);
            const zGaps = storyCutRects
              .filter(({ wr }) => xk > wr.bx1 + 0.02 && xk < wr.bx2 - 0.02)
              .map(({ wr }): [number, number] => [wr.bz1, wr.bz2]);
            subtractIntervals(-Dz / 2, Dz / 2, zGaps).forEach(([sz1, sz2]) => {
              const y1 = storyBeamTopY + stringerH * 0.5 + getFloorDeltaY(xk, sz1);
              const y2 = storyBeamTopY + stringerH * 0.5 + getFloorDeltaY(xk, sz2);
              addSlopedStringer(new THREE.Vector3(xk, y1, sz1), new THREE.Vector3(xk, y2, sz2), stringerH, stringerWebW, beamMat);
            });

            stoolZs.forEach((sz) => {
              if (isInAnyCutBox(xk, sz)) return;
              const yTop = storyBeamTopY + stringerH * 0.4 + getFloorDeltaY(xk, sz);
              if (yTop - storyBeamTopY > 0.025) {
                addBar(new THREE.Vector3(xk, storyBeamTopY, sz), new THREE.Vector3(xk, yTop, sz), 0.04, darkSteelMat, false);
              }
            });
          }
        }
      }

      // Platform Floor Grating / Angled Tread Plate Deck (per story, honoring custom polygon OR layer-scoped cutouts)
      let storyDeckGeo: THREE.BufferGeometry;
      if (isCustomDrawnPoly && drawnPts) {
        const polyShape = new THREE.Shape();
        drawnPts.forEach((pt, i) => {
          const sx = toDrawnWX(pt.x);
          const sy = -toDrawnWZ(pt.z);
          if (i === 0) polyShape.moveTo(sx, sy);
          else polyShape.lineTo(sx, sy);
        });
        polyShape.closePath();
        storyCutouts.forEach((c) => {
          const wr = getWorldCutRect(c);
          if (c.isCircular) {
            const hole = new THREE.Path();
            hole.absarc(wr.wx, -wr.wz, c.radius, 0, Math.PI * 2, true);
            polyShape.holes.push(hole);
          } else {
            const hole = new THREE.Path();
            hole.moveTo(wr.ox1, -wr.oz2);
            hole.lineTo(wr.ox1, -wr.oz1);
            hole.lineTo(wr.ox2, -wr.oz1);
            hole.lineTo(wr.ox2, -wr.oz2);
            hole.closePath();
            polyShape.holes.push(hole);
          }
        });
        storyDeckGeo = new THREE.ExtrudeGeometry(polyShape, {
          depth: deckThickness,
          bevelEnabled: false,
          curveSegments: 24,
        });
        storyDeckGeo.rotateX(-Math.PI / 2);
      } else {
        storyDeckGeo = buildDeckGeoForStory(storyCutouts);
      }
      const deckMesh = new THREE.Mesh(storyDeckGeo, deckMat);
      if (floorSlopeEnabled && floorAngleRad > 0.0001 && !isCustomDrawnPoly) {
        const cosA = Math.max(0.5, Math.cos(floorAngleRad));
        deckMesh.position.set(0, storyBeamTopY + stringerH + floorRise / 2, 0);
        if (slopeDir === 'up_right') {
          deckMesh.rotation.z = floorAngleRad;
          deckMesh.scale.x = 1 / cosA;
        } else if (slopeDir === 'up_left') {
          deckMesh.rotation.z = -floorAngleRad;
          deckMesh.scale.x = 1 / cosA;
        } else if (slopeDir === 'up_front') {
          deckMesh.rotation.x = -floorAngleRad;
          deckMesh.scale.z = 1 / cosA;
        } else {
          deckMesh.rotation.x = floorAngleRad;
          deckMesh.scale.z = 1 / cosA;
        }
      } else {
        deckMesh.position.set(0, storyBeamTopY, 0);
      }
      deckMesh.receiveShadow = true;
      deckMesh.castShadow = true;
      platformGroup.add(deckMesh);

      // Full Structural Boxed Header & Trimmer Beams + Guardrails Around Each Cutout on This Story
      storyCutRects.forEach(({ c, wr }) => {
        const hdrW = Math.max(boxW, 0.08);
        const hdrH = Math.max(boxH, beamD * 0.78);
        const hdrCenterY = storyBeamTopY - hdrH / 2;

        if (!c.touchesLeft) {
          const hLeft = new THREE.Mesh(new THREE.BoxGeometry(hdrW, hdrH, Dz), boxSupportMat);
          hLeft.position.set(wr.bx1, hdrCenterY, 0);
          hLeft.castShadow = true;
          hLeft.receiveShadow = true;
          platformGroup.add(hLeft);
        }
        if (!c.touchesRight) {
          const hRight = new THREE.Mesh(new THREE.BoxGeometry(hdrW, hdrH, Dz), boxSupportMat);
          hRight.position.set(wr.bx2, hdrCenterY, 0);
          hRight.castShadow = true;
          hRight.receiveShadow = true;
          platformGroup.add(hRight);
        }
        const innerSpanX = Math.max(0, wr.bx2 - wr.bx1);
        if (innerSpanX > 0.08) {
          if (!c.touchesRear) {
            const tRear = new THREE.Mesh(new THREE.BoxGeometry(innerSpanX, hdrH, hdrW), boxSupportMat);
            tRear.position.set((wr.bx1 + wr.bx2) / 2, hdrCenterY, wr.bz1);
            tRear.castShadow = true;
            tRear.receiveShadow = true;
            platformGroup.add(tRear);
          }
          if (!c.touchesFront) {
            const tFront = new THREE.Mesh(new THREE.BoxGeometry(innerSpanX, hdrH, hdrW), boxSupportMat);
            tFront.position.set((wr.bx1 + wr.bx2) / 2, hdrCenterY, wr.bz2);
            tFront.castShadow = true;
            tFront.receiveShadow = true;
            platformGroup.add(tFront);
          }
        }

        const cutDeckTopY = storyBeamTopY + deckThickness + stringerH + getFloorDeltaY(wr.wx, wr.wz);
        if (c.isCircular) {
          const collarRing = new THREE.Mesh(
            new THREE.CylinderGeometry(c.radius + 0.04, c.radius + 0.04, hdrH * 0.75, 32, 1, true),
            darkSteelMat
          );
          collarRing.position.set(wr.wx, storyBeamTopY - hdrH * 0.375, wr.wz);
          platformGroup.add(collarRing);
          if (inputs.includeHandrails && c.includeGuardrails) {
            addCircularCutoutRailsAtY(wr.wx, wr.wz, c.radius + 0.03, cutDeckTopY);
          }
        } else {
          const tx1 = Math.max(-halfDeckX + 0.03, wr.ox1);
          const tx2 = Math.min(halfDeckX - 0.03, wr.ox2);
          const tz1 = Math.max(-halfDeckZ + 0.03, wr.oz1);
          const tz2 = Math.min(halfDeckZ - 0.03, wr.oz2);
          const gy = (wx: number, wz: number) => storyBeamTopY + deckThickness + stringerH + getFloorDeltaY(wx, wz);
          if (tz1 > -halfDeckZ + 0.05 && inputs.includeHandrails && c.includeGuardrails) {
            addRailSegment3D(tx1, gy(tx1, tz1), tz1, tx2, gy(tx2, tz1), tz1);
          }
          if (tz2 < halfDeckZ - 0.05 && inputs.includeHandrails && c.includeGuardrails) {
            addRailSegment3D(tx1, gy(tx1, tz2), tz2, tx2, gy(tx2, tz2), tz2);
          }
          if (tx1 > -halfDeckX + 0.05 && inputs.includeHandrails && c.includeGuardrails) {
            addRailSegment3D(tx1, gy(tx1, tz1), tz1, tx1, gy(tx1, tz2), tz2);
          }
          if (tx2 < halfDeckX - 0.05 && inputs.includeHandrails && c.includeGuardrails) {
            addRailSegment3D(tx2, gy(tx2, tz1), tz1, tx2, gy(tx2, tz2), tz2);
          }
        }
      });

      // Single-Story Staircase & Optional Top Landing (rendered cleanly on Story 1 when maxServedStory === 1)
      if (stairMaxServedStory === 1 && story === 1) {
        const railEdgeX = railHalfX;
        const railEdgeZ = railHalfZ;
        const deckEdgeAlignCoord = (side: StairPlacement) =>
          side === 'front_side' ? railEdgeZ : side === 'rear_side' ? -railEdgeZ : side === 'left_end' ? -railEdgeX : railEdgeX;
        const edgeRailLine = deckEdgeAlignCoord(inputs.stairPlacement);

        if (hasLanding && landD > 0.1) {
          const landCenterX = gateCenterX + nDirX * (landD / 2);
          const landCenterZ = gateCenterZ + nDirZ * (landD / 2);
          const landSizeX = Math.abs(uDirX) > 0.5 ? landW : landD;
          const landSizeZ = Math.abs(uDirZ) > 0.5 ? landW : landD;

          const landDeck = new THREE.Mesh(
            new THREE.BoxGeometry(landSizeX, deckThickness, landSizeZ),
            deckMat
          );
          landDeck.position.set(landCenterX, attachBeamTopY + deckThickness / 2, landCenterZ);
          landDeck.castShadow = true;
          landDeck.receiveShadow = true;
          platformGroup.add(landDeck);

          const subH = Math.min(beamD * 0.72, 0.18);
          const subY = attachBeamTopY - subH / 2;
          const outerX = gateCenterX + nDirX * (landD - 0.04);
          const outerZ = gateCenterZ + nDirZ * (landD - 0.04);

          [-landW / 2 + 0.04, landW / 2 - 0.04].forEach((uOff) => {
            const pIn = new THREE.Vector3(gateCenterX + uDirX * uOff, subY, gateCenterZ + uDirZ * uOff);
            const pOut = new THREE.Vector3(outerX + uDirX * uOff, subY, outerZ + uDirZ * uOff);
            addBar(pIn, pOut, subH * 0.52, darkSteelMat, false);
          });
          addBar(
            new THREE.Vector3(outerX + uDirX * (-landW / 2 + 0.04), subY, outerZ + uDirZ * (-landW / 2 + 0.04)),
            new THREE.Vector3(outerX + uDirX * (landW / 2 - 0.04), subY, outerZ + uDirZ * (landW / 2 - 0.04)),
            subH * 0.52,
            darkSteelMat,
            false
          );

          if (flightDir !== 'straight' && landD > stairW + 0.12) {
            const headerN = landD - stairW - 0.04;
            const headerX = gateCenterX + nDirX * headerN;
            const headerZ = gateCenterZ + nDirZ * headerN;
            addBar(
              new THREE.Vector3(headerX + uDirX * (-landW / 2 + 0.04), subY, headerZ + uDirZ * (-landW / 2 + 0.04)),
              new THREE.Vector3(headerX + uDirX * (landW / 2 - 0.04), subY, headerZ + uDirZ * (landW / 2 - 0.04)),
              subH * 0.48,
              darkSteelMat,
              false
            );
          }

          if (inputs.landingSupportType === 'two_support_legs') {
            [-landW / 2 + 0.06, landW / 2 - 0.06].forEach((uOff) => {
              const isExitSide =
                (flightDir === 'turn_neg' && uOff < 0) ||
                (flightDir === 'turn_pos' && uOff > 0);
              const legDistN = isExitSide
                ? Math.max(0.24, landD - stairW - 0.16)
                : Math.max(0.24, landD - 0.06);
              const legX = gateCenterX + nDirX * legDistN + uDirX * uOff;
              const legZ = gateCenterZ + nDirZ * legDistN + uDirZ * uOff;
              addLandingSupportColumn(legX, legZ, attachBeamTopY);

              if (isExitSide && landD - 0.06 - legDistN > 0.25) {
                const braceStart = new THREE.Vector3(
                  legX,
                  Math.max(baseOffsetY + 0.35, attachBeamTopY - Math.min(0.65, Hy * 0.4)),
                  legZ
                );
                const braceEnd = new THREE.Vector3(
                  outerX + uDirX * uOff,
                  subY,
                  outerZ + uDirZ * uOff
                );
                addBar(braceStart, braceEnd, 0.055, darkSteelMat, false);
              }

              if (showVectors && results.landingLegReactionKn > 0) {
                const legArrow = new THREE.ArrowHelper(
                  new THREE.Vector3(0, 1, 0),
                  new THREE.Vector3(legX, 0.02, legZ),
                  0.42,
                  0x10b981,
                  0.14,
                  0.08
                );
                platformGroup.add(legArrow);
              }
            });
          } else if (inputs.landingSupportType === 'cantilever_brackets') {
            const braceDrop = Math.min(Hy * 0.55, landD * 0.85);
            [-landW / 2 + 0.05, landW / 2 - 0.05].forEach((uOff) => {
              const pOuter = new THREE.Vector3(outerX + uDirX * uOff, subY, outerZ + uDirZ * uOff);
              const pInner = new THREE.Vector3(
                gateCenterX + uDirX * uOff,
                attachBeamTopY - braceDrop,
                gateCenterZ + uDirZ * uOff
              );
              addBar(pInner, pOuter, 0.055, darkSteelMat, false);
            });
          }

          // Landing guardrails connecting flush to platform gate stanchions at `edgeRailLine`
          if (inputs.includeHandrails) {
            const innerX1 = (Math.abs(uDirX) > 0.5 ? gateCenterX + uDirX * (-landW / 2) : edgeRailLine);
            const innerZ1 = (Math.abs(uDirZ) > 0.5 ? gateCenterZ + uDirZ * (-landW / 2) : edgeRailLine);
            const innerX2 = (Math.abs(uDirX) > 0.5 ? gateCenterX + uDirX * (landW / 2) : edgeRailLine);
            const innerZ2 = (Math.abs(uDirZ) > 0.5 ? gateCenterZ + uDirZ * (landW / 2) : edgeRailLine);

            const outU1 = gateCenterX + uDirX * (-landW / 2) + nDirX * (landD - 0.03);
            const outZ1 = gateCenterZ + uDirZ * (-landW / 2) + nDirZ * (landD - 0.03);
            const outU2 = gateCenterX + uDirX * (landW / 2) + nDirX * (landD - 0.03);
            const outZ2 = gateCenterZ + uDirZ * (landW / 2) + nDirZ * (landD - 0.03);

            if (flightDir !== 'turn_neg') {
              addRailSegmentAtY(innerX1, innerZ1, outU1, outZ1, storyDeckTopY);
            } else if (landD > stairW + 0.08) {
              const gapEnd = landD - stairW;
              addRailSegmentAtY(
                innerX1,
                innerZ1,
                gateCenterX + uDirX * (-landW / 2) + nDirX * gapEnd,
                gateCenterZ + uDirZ * (-landW / 2) + nDirZ * gapEnd,
                storyDeckTopY
              );
            }

            if (flightDir !== 'turn_pos') {
              addRailSegmentAtY(innerX2, innerZ2, outU2, outZ2, storyDeckTopY);
            } else if (landD > stairW + 0.08) {
              const gapEnd = landD - stairW;
              addRailSegmentAtY(
                innerX2,
                innerZ2,
                gateCenterX + uDirX * (landW / 2) + nDirX * gapEnd,
                gateCenterZ + uDirZ * (landW / 2) + nDirZ * gapEnd,
                storyDeckTopY
              );
            }

            if (flightDir !== 'straight') {
              addRailSegmentAtY(outU1, outZ1, outU2, outZ2, storyDeckTopY);
            } else if (landW > stairW + 0.08) {
              const sideSpan = (landW - stairW) / 2;
              addRailSegmentAtY(
                outU1,
                outZ1,
                gateCenterX + uDirX * (-landW / 2 + sideSpan) + nDirX * (landD - 0.03),
                gateCenterZ + uDirZ * (-landW / 2 + sideSpan) + nDirZ * (landD - 0.03),
                storyDeckTopY
              );
              addRailSegmentAtY(
                gateCenterX + uDirX * (landW / 2 - sideSpan) + nDirX * (landD - 0.03),
                gateCenterZ + uDirZ * (landW / 2 - sideSpan) + nDirZ * (landD - 0.03),
                outU2,
                outZ2,
                storyDeckTopY
              );
            }
          }
        }

        // Single-story stair flight top & bottom coordinates
        let stairStartX = Math.abs(nDirX) > 0.5 ? edgeRailLine : gateCenterX;
        let stairStartZ = Math.abs(nDirZ) > 0.5 ? edgeRailLine : gateCenterZ;
        let stairDirX = nDirX;
        let stairDirZ = nDirZ;

        if (hasLanding) {
          if (flightDir === 'straight') {
            stairStartX = gateCenterX + nDirX * (landD - 0.03);
            stairStartZ = gateCenterZ + nDirZ * (landD - 0.03);
          } else if (flightDir === 'turn_neg') {
            const attachDistN = landD - stairW / 2 - 0.015;
            stairStartX = gateCenterX + nDirX * attachDistN - uDirX * (landW / 2);
            stairStartZ = gateCenterZ + nDirZ * attachDistN - uDirZ * (landW / 2);
            stairDirX = -uDirX;
            stairDirZ = -uDirZ;
          } else {
            const attachDistN = landD - stairW / 2 - 0.015;
            stairStartX = gateCenterX + nDirX * attachDistN + uDirX * (landW / 2);
            stairStartZ = gateCenterZ + nDirZ * attachDistN + uDirZ * (landW / 2);
            stairDirX = uDirX;
            stairDirZ = uDirZ;
          }
        }

        addStairFlight3D(
          stairStartX,
          stairStartZ,
          storyDeckTopY,
          stairStartX + stairDirX * stairRun,
          stairStartZ + stairDirZ * stairRun,
          0.04,
          stairW,
          nSteps,
          true
        );
      }
    }

    // 2B. Unified Multi-Level Continuous Staircase (Wrap-Around / Switchback Tower / Straight Continuous)
    if (stairMaxServedStory >= 2) {
      const attachFloorDeltaY = floorSlopeEnabled ? stringerH + getFloorDeltaY(gateCenterX, gateCenterZ) : 0;
      const getLevelTopY = (sNum: number) =>
        sNum === 0 ? 0.04 : sNum * Hy + deckThickness + attachFloorDeltaY;

      if (activeMultiStairStyle === 'wrap_around') {
        type EdgeWrapDef = {
          side: StairPlacement;
          halfSpan: number;
          edgeDist: number;
          railDist: number;
          ccwSign: 1 | -1;
          nX: number;
          nZ: number;
          tX: number;
          tZ: number;
        };
        const edgeDefs: Record<StairPlacement, EdgeWrapDef> = {
          front_side: {
            side: 'front_side',
            halfSpan: halfDeckX,
            edgeDist: halfDeckZ,
            railDist: railHalfZ,
            ccwSign: 1,
            nX: 0,
            nZ: 1,
            tX: 1,
            tZ: 0,
          },
          right_end: {
            side: 'right_end',
            halfSpan: halfDeckZ,
            edgeDist: halfDeckX,
            railDist: railHalfX,
            ccwSign: -1,
            nX: 1,
            nZ: 0,
            tX: 0,
            tZ: 1,
          },
          rear_side: {
            side: 'rear_side',
            halfSpan: halfDeckX,
            edgeDist: halfDeckZ,
            railDist: railHalfZ,
            ccwSign: -1,
            nX: 0,
            nZ: -1,
            tX: 1,
            tZ: 0,
          },
          left_end: {
            side: 'left_end',
            halfSpan: halfDeckZ,
            edgeDist: halfDeckX,
            railDist: railHalfX,
            ccwSign: 1,
            nX: -1,
            nZ: 0,
            tX: 0,
            tZ: 1,
          },
        };
        const orderCCW: StairPlacement[] = ['front_side', 'right_end', 'rear_side', 'left_end'];
        const orderCW: StairPlacement[] = ['front_side', 'left_end', 'rear_side', 'right_end'];
        const cycle = wrapDir === 'cw' ? orderCW : orderCCW;
        const startPos = cycle.indexOf(inputs.stairPlacement);
        const walkStripW = stairW + 0.08;
        const vestLen = Math.min(1.05, Math.max(0.85, stairW));

        const toWorldFromEdge = (ed: EdgeWrapDef, uVal: number, nVal: number): [number, number] => [
          ed.tX * uVal + ed.nX * nVal,
          ed.tZ * uVal + ed.nZ * nVal,
        ];

        let nextStartOffset = 0;

        for (let s = 1; s <= stairMaxServedStory; s++) {
          const edgeIdx = (startPos + (s - 1)) % 4;
          const ed = edgeDefs[cycle[edgeIdx]];
          const nextEd = edgeDefs[cycle[(edgeIdx + 1) % 4]];
          const uDirSign = wrapDir === 'ccw' ? ed.ccwSign : -ed.ccwSign;
          const nextDirSign = wrapDir === 'ccw' ? nextEd.ccwSign : -nextEd.ccwSign;
          const uStartCorner = -uDirSign * ed.halfSpan;
          const uEndCorner = uDirSign * ed.halfSpan;
          const topY = getLevelTopY(s);
          const botY = getLevelTopY(s - 1);
          const midN = ed.edgeDist + 0.04 + stairW / 2;

          let uFlightTop = uEndCorner - uDirSign * vestLen;
          let uFlightBot = uFlightTop - uDirSign * stairRun;
          if (s >= 2) {
            uFlightBot = uStartCorner + uDirSign * nextStartOffset;
            uFlightTop = uFlightBot + uDirSign * stairRun;
          }

          const [topWX, topWZ] = toWorldFromEdge(ed, uFlightTop, midN);
          const [botWX, botWZ] = toWorldFromEdge(ed, uFlightBot, midN);
          addStairFlight3D(topWX, topWZ, topY, botWX, botWZ, botY, stairW, nSteps, s === 1);

          const hasNextFlight = s < stairMaxServedStory;
          const remOnEd = uDirSign * (uEndCorner - uFlightTop);
          const innerRailN = ed.railDist;
          const outerRailN = ed.edgeDist + walkStripW - 0.03;

          if (remOnEd >= 0.75) {
            // Landing and entry gate fit cleanly along edge `ed` itself
            const gateWidthWrap = Math.min(remOnEd, Math.max(0.85, stairW));
            const uGateA = uFlightTop;
            const uGateB = uFlightTop + uDirSign * gateWidthWrap;
            const uGateMin = Math.max(-ed.halfSpan, Math.min(uGateA, uGateB));
            const uGateMax = Math.min(ed.halfSpan, Math.max(uGateA, uGateB));
            const uVestEnd = uEndCorner + uDirSign * (hasNextFlight ? walkStripW : 0);
            const uLandMin = Math.min(uFlightTop, uVestEnd);
            const uLandMax = Math.max(uFlightTop, uVestEnd);

            const [p1x, p1z] = toWorldFromEdge(ed, uLandMin, ed.edgeDist);
            const [p2x, p2z] = toWorldFromEdge(ed, uLandMax, ed.edgeDist + walkStripW);
            const { beamTopY } = addRectSteelLanding(
              Math.min(p1x, p2x),
              Math.max(p1x, p2x),
              Math.min(p1z, p2z),
              Math.max(p1z, p2z),
              topY
            );

            const [oc1x, oc1z] = toWorldFromEdge(ed, uFlightTop, ed.edgeDist + walkStripW - 0.05);
            const [oc2x, oc2z] = toWorldFromEdge(ed, uVestEnd - uDirSign * 0.05, ed.edgeDist + walkStripW - 0.05);
            addLandingSupportColumn(oc1x, oc1z, beamTopY);
            addLandingSupportColumn(oc2x, oc2z, beamTopY);

            if (servedStories.includes(s) && uGateMax - uGateMin >= 0.45) {
              addDeckGate(s, ed.side, uGateMin, uGateMax);
            }

            if (inputs.includeHandrails) {
              const uArrEdge = uFlightTop + uDirSign * 0.02;
              const uFarEdge = uVestEnd - uDirSign * 0.02;

              // Outer long edge of landing
              const [ox1, oz1] = toWorldFromEdge(ed, uArrEdge, outerRailN);
              const [ox2, oz2] = toWorldFromEdge(ed, uFarEdge, outerRailN);
              addRailSegmentAtY(ox1, oz1, ox2, oz2, topY);

              // Arrival shoulder connecting inner deck rail to inner stair stringer
              const [sx1, sz1] = toWorldFromEdge(ed, uArrEdge, innerRailN);
              const [sx2, sz2] = toWorldFromEdge(ed, uArrEdge, ed.edgeDist + 0.04);
              addRailSegmentAtY(sx1, sz1, sx2, sz2, topY);

              // Far corner outer face
              const [fx1, fz1] = toWorldFromEdge(ed, uFarEdge, hasNextFlight ? ed.edgeDist + 0.02 : innerRailN);
              const [fx2, fz2] = toWorldFromEdge(ed, uFarEdge, outerRailN);
              addRailSegmentAtY(fx1, fz1, fx2, fz2, topY);
            }

            nextStartOffset = 0;
          } else {
            // Flight `s` arrives near or past `uEndCorner`; wrap landing & open gate onto `nextEd`
            const overPastCorner = Math.max(0, -remOnEd);
            const uOuterEnd = uEndCorner + uDirSign * (overPastCorner + walkStripW);
            const uLandMin = Math.min(uFlightTop, uOuterEnd);
            const uLandMax = Math.max(uFlightTop, uOuterEnd);

            const [p1x, p1z] = toWorldFromEdge(ed, uLandMin, ed.edgeDist);
            const [p2x, p2z] = toWorldFromEdge(ed, uLandMax, ed.edgeDist + walkStripW);
            const { beamTopY } = addRectSteelLanding(
              Math.min(p1x, p2x),
              Math.max(p1x, p2x),
              Math.min(p1z, p2z),
              Math.max(p1z, p2z),
              topY
            );

            const [oc1x, oc1z] = toWorldFromEdge(ed, uFlightTop, ed.edgeDist + walkStripW - 0.05);
            const [oc2x, oc2z] = toWorldFromEdge(ed, uOuterEnd - uDirSign * 0.05, ed.edgeDist + walkStripW - 0.05);
            addLandingSupportColumn(oc1x, oc1z, beamTopY);
            addLandingSupportColumn(oc2x, oc2z, beamTopY);

            const nextStartCorner = -nextDirSign * nextEd.halfSpan;
            const nextGateW = Math.min(nextEd.halfSpan * 1.25, Math.max(0.90, stairW));
            const uNextPadEnd = nextStartCorner + nextDirSign * nextGateW;
            const padOuterN = nextEd.edgeDist + walkStripW + overPastCorner;

            const needCornerPad = servedStories.includes(s) || hasNextFlight;
            if (needCornerPad) {
              const [np1x, np1z] = toWorldFromEdge(nextEd, Math.min(nextStartCorner, uNextPadEnd), nextEd.edgeDist);
              const [np2x, np2z] = toWorldFromEdge(nextEd, Math.max(nextStartCorner, uNextPadEnd), padOuterN);
              const { beamTopY: padBeamTopY } = addRectSteelLanding(
                Math.min(np1x, np2x),
                Math.max(np1x, np2x),
                Math.min(np1z, np2z),
                Math.max(np1z, np2z),
                topY
              );

              const [pcX, pcZ] = toWorldFromEdge(nextEd, uNextPadEnd - nextDirSign * 0.05, padOuterN - 0.05);
              addLandingSupportColumn(pcX, pcZ, padBeamTopY);

              if (servedStories.includes(s)) {
                addDeckGate(
                  s,
                  nextEd.side,
                  Math.min(nextStartCorner, uNextPadEnd),
                  Math.max(nextStartCorner, uNextPadEnd)
                );
              }
            }

            if (inputs.includeHandrails) {
              const uArrEdge = uFlightTop + uDirSign * 0.02;
              const uFarEdge = uOuterEnd - uDirSign * 0.02;

              // Outer long edge of main landing strip
              const [ox1, oz1] = toWorldFromEdge(ed, uArrEdge, outerRailN);
              const [ox2, oz2] = toWorldFromEdge(ed, uFarEdge, outerRailN);
              addRailSegmentAtY(ox1, oz1, ox2, oz2, topY);

              // Far outer end of main landing strip
              const [fx1, fz1] = toWorldFromEdge(
                ed,
                uFarEdge,
                needCornerPad ? ed.edgeDist + 0.02 : innerRailN
              );
              const [fx2, fz2] = toWorldFromEdge(ed, uFarEdge, outerRailN);
              addRailSegmentAtY(fx1, fz1, fx2, fz2, topY);

              if (remOnEd > 0.08) {
                const [sx1, sz1] = toWorldFromEdge(ed, uArrEdge, innerRailN);
                const [sx2, sz2] = toWorldFromEdge(ed, uArrEdge, ed.edgeDist + 0.04);
                addRailSegmentAtY(sx1, sz1, sx2, sz2, topY);
              }

              if (needCornerPad) {
                const padOuterRailN = padOuterN - 0.03;
                const uNextEndInset = uNextPadEnd - nextDirSign * 0.02;

                // Outer back rail of corner pad
                const [bx1, bz1] = toWorldFromEdge(nextEd, nextStartCorner, padOuterRailN);
                const [bx2, bz2] = toWorldFromEdge(nextEd, uNextEndInset, padOuterRailN);
                addRailSegmentAtY(bx1, bz1, bx2, bz2, topY);

                // Shield stair stairwell edge if Flight `s` overshot the corner
                if (overPastCorner > 0.08) {
                  const [wx1, wz1] = toWorldFromEdge(nextEd, nextStartCorner, nextEd.railDist);
                  const [wx2, wz2] = toWorldFromEdge(nextEd, nextStartCorner, nextEd.edgeDist + overPastCorner);
                  addRailSegmentAtY(wx1, wz1, wx2, wz2, topY);
                }

                // Far face of corner pad facing Flight `s+1`
                if (hasNextFlight) {
                  if (padOuterRailN - (nextEd.edgeDist + walkStripW) > 0.08) {
                    const [nx1, nz1] = toWorldFromEdge(nextEd, uNextEndInset, nextEd.edgeDist + walkStripW);
                    const [nx2, nz2] = toWorldFromEdge(nextEd, uNextEndInset, padOuterRailN);
                    addRailSegmentAtY(nx1, nz1, nx2, nz2, topY);
                  }
                } else {
                  const [nx1, nz1] = toWorldFromEdge(nextEd, uNextEndInset, nextEd.railDist);
                  const [nx2, nz2] = toWorldFromEdge(nextEd, uNextEndInset, padOuterRailN);
                  addRailSegmentAtY(nx1, nz1, nx2, nz2, topY);
                }
              }
            }

            nextStartOffset = hasNextFlight ? nextGateW : 0;
          }
        }
      } else if (activeMultiStairStyle === 'switchback_tower') {
        const laneGap = 0.14;
        const towerW = Math.max(stairW * 2 + laneGap, 1.5);
        const clampedTowerOffset =
          edgeLen > towerW ? THREE.MathUtils.clamp(edgeOffset, -edgeLen / 2 + towerW / 2, edgeLen / 2 - towerW / 2) : 0;
        const towerCX = gateBaseX + uDirX * clampedTowerOffset;
        const towerCZ = gateBaseZ + uDirZ * clampedTowerOffset;
        const landD_sw = Math.max(0.95, stairW + 0.08);
        const halfRun = Math.max(0.95, stairRun * 0.54);
        const halfLandD = Math.max(0.90, stairW + 0.05);
        const halfSteps = Math.max(2, Math.ceil(nSteps / 2));
        const laneOff = stairW / 2 + laneGap / 2;
        const railEdgeLine =
          inputs.stairPlacement === 'front_side'
            ? railHalfZ
            : inputs.stairPlacement === 'rear_side'
            ? -railHalfZ
            : inputs.stairPlacement === 'left_end'
            ? -railHalfX
            : railHalfX;

        const ptTower = (uOff: number, nDist: number): [number, number] => [
          towerCX + uDirX * uOff + nDirX * nDist,
          towerCZ + uDirZ * uOff + nDirZ * nDist,
        ];

        // 6 full-height structural steel tower columns from ground to top served landing
        const maxTowerBeamY = getLevelTopY(stairMaxServedStory) - deckThickness;
        [-towerW / 2 + 0.05, towerW / 2 - 0.05].forEach((uC) => {
          [landD_sw - 0.05, landD_sw + halfRun + 0.05, landD_sw + halfRun + halfLandD - 0.05].forEach((nC) => {
            const [cx, cz] = ptTower(uC, nC);
            addLandingSupportColumn(cx, cz, maxTowerBeamY);
          });
        });

        for (let s = 1; s <= stairMaxServedStory; s++) {
          const prevY = getLevelTopY(s - 1);
          const halfY = (s - 0.5) * Hy + deckThickness + attachFloorDeltaY;
          const topY = getLevelTopY(s);

          // Main Story Landing `s` at `n in [0 .. landD_sw]`
          const [slA1, slAz1] = ptTower(-towerW / 2, 0);
          const [slA2, slAz2] = ptTower(towerW / 2, landD_sw);
          addRectSteelLanding(Math.min(slA1, slA2), Math.max(slA1, slA2), Math.min(slAz1, slAz2), Math.max(slAz1, slAz2), topY);

          // Half-Landing `s` at `n in [landD_sw + halfRun .. landD_sw + halfRun + halfLandD]`
          const [hlA1, hlAz1] = ptTower(-towerW / 2, landD_sw + halfRun);
          const [hlA2, hlAz2] = ptTower(towerW / 2, landD_sw + halfRun + halfLandD);
          addRectSteelLanding(Math.min(hlA1, hlA2), Math.max(hlA1, hlA2), Math.min(hlAz1, hlAz2), Math.max(hlAz1, hlAz2), halfY);

          // Lower Half-Flight: climbs outward on Lane A (-laneOff) from prevY to halfY
          const [lTopX, lTopZ] = ptTower(-laneOff, landD_sw + halfRun);
          const [lBotX, lBotZ] = ptTower(-laneOff, landD_sw);
          addStairFlight3D(lTopX, lTopZ, halfY, lBotX, lBotZ, prevY, stairW, halfSteps, s === 1);

          // Upper Half-Flight: turns 180° and climbs inward on Lane B (+laneOff) from halfY to topY
          const [uTopX, uTopZ] = ptTower(laneOff, landD_sw);
          const [uBotX, uBotZ] = ptTower(laneOff, landD_sw + halfRun);
          addStairFlight3D(uTopX, uTopZ, topY, uBotX, uBotZ, halfY, stairW, halfSteps, false);

          // Open deck gate along Lane B (+laneOff side) if story `s` is served
          if (servedStories.includes(s)) {
            addDeckGate(
              s,
              inputs.stairPlacement,
              clampedTowerOffset - towerW / 2 + 0.04,
              clampedTowerOffset + towerW / 2 - 0.04
            );
          }

          if (inputs.includeHandrails) {
            const innerX1 = Math.abs(uDirX) > 0.5 ? towerCX + uDirX * (-towerW / 2 + 0.02) : railEdgeLine;
            const innerZ1 = Math.abs(uDirZ) > 0.5 ? towerCZ + uDirZ * (-towerW / 2 + 0.02) : railEdgeLine;
            const innerX2 = Math.abs(uDirX) > 0.5 ? towerCX + uDirX * (towerW / 2 - 0.02) : railEdgeLine;
            const innerZ2 = Math.abs(uDirZ) > 0.5 ? towerCZ + uDirZ * (towerW / 2 - 0.02) : railEdgeLine;
            const [sOut1X, sOut1Z] = ptTower(-towerW / 2 + 0.02, landD_sw - 0.02);
            const [sOut2X, sOut2Z] = ptTower(towerW / 2 - 0.02, landD_sw - 0.02);

            // Side rails of Story Landing `s`
            addRailSegmentAtY(innerX1, innerZ1, sOut1X, sOut1Z, topY);
            addRailSegmentAtY(innerX2, innerZ2, sOut2X, sOut2Z, topY);

            // If this is the top landing (no flight climbing outward on Lane A), close Lane A outer mouth
            if (s === stairMaxServedStory) {
              const [mMidX, mMidZ] = ptTower(0, landD_sw - 0.02);
              addRailSegmentAtY(sOut1X, sOut1Z, mMidX, mMidZ, topY);
            }
            // If story `s` is NOT served, close the inner edge of the story landing
            if (!servedStories.includes(s)) {
              const [ci1X, ci1Z] = ptTower(-towerW / 2 + 0.02, 0.04);
              const [ci2X, ci2Z] = ptTower(towerW / 2 - 0.02, 0.04);
              addRailSegmentAtY(ci1X, ci1Z, ci2X, ci2Z, topY);
            }

            // Outer 3-sided guardrail around Half-Landing `s`
            const [hIn1X, hIn1Z] = ptTower(-towerW / 2 + 0.02, landD_sw + halfRun + 0.02);
            const [hIn2X, hIn2Z] = ptTower(towerW / 2 - 0.02, landD_sw + halfRun + 0.02);
            const [hOut1X, hOut1Z] = ptTower(-towerW / 2 + 0.02, landD_sw + halfRun + halfLandD - 0.03);
            const [hOut2X, hOut2Z] = ptTower(towerW / 2 - 0.02, landD_sw + halfRun + halfLandD - 0.03);
            addRailSegmentAtY(hIn1X, hIn1Z, hOut1X, hOut1Z, halfY);
            addRailSegmentAtY(hOut1X, hOut1Z, hOut2X, hOut2Z, halfY);
            addRailSegmentAtY(hIn2X, hIn2Z, hOut2X, hOut2Z, halfY);
          }
        }
      } else {
        // 'straight_continuous': Sequential parallel flights running along the selected platform edge
        const landSegLen = Math.max(0.90, stairW);
        const walkStripW = stairW + 0.08;
        const baseEdgeHalf = edgeLen / 2;
        const totalSeqLen = stairMaxServedStory * (stairRun + landSegLen);
        const startU = -Math.min(baseEdgeHalf - 0.05, totalSeqLen * 0.5 - stairRun * 0.25);

        const toWorldSeq = (uVal: number, nVal: number): [number, number] => [
          gateBaseX + uDirX * uVal + nDirX * nVal,
          gateBaseZ + uDirZ * uVal + nDirZ * nVal,
        ];
        const railEdgeLine =
          inputs.stairPlacement === 'front_side'
            ? railHalfZ
            : inputs.stairPlacement === 'rear_side'
            ? -railHalfZ
            : inputs.stairPlacement === 'left_end'
            ? -railHalfX
            : railHalfX;

        for (let s = 1; s <= stairMaxServedStory; s++) {
          const topY = getLevelTopY(s);
          const botY = getLevelTopY(s - 1);
          const uFlightBot = startU + (s - 1) * (stairRun + landSegLen);
          const uFlightTop = uFlightBot + stairRun;
          const uLandEnd = uFlightTop + landSegLen;
          const midN = 0.04 + stairW / 2;

          const [topWX, topWZ] = toWorldSeq(uFlightTop, midN);
          const [botWX, botWZ] = toWorldSeq(uFlightBot, midN);
          addStairFlight3D(topWX, topWZ, topY, botWX, botWZ, botY, stairW, nSteps, s === 1);

          const [l1x, l1z] = toWorldSeq(uFlightTop, 0);
          const [l2x, l2z] = toWorldSeq(uLandEnd, walkStripW);
          const { beamTopY } = addRectSteelLanding(
            Math.min(l1x, l2x),
            Math.max(l1x, l2x),
            Math.min(l1z, l2z),
            Math.max(l1z, l2z),
            topY
          );

          [uFlightTop + 0.05, uLandEnd - 0.05].forEach((uc) => {
            const [cx, cz] = toWorldSeq(uc, walkStripW - 0.05);
            addLandingSupportColumn(cx, cz, beamTopY);
          });

          const overlapMin = Math.max(-baseEdgeHalf, uFlightTop);
          const overlapMax = Math.min(baseEdgeHalf, uLandEnd);
          const fitsGateDirectly = overlapMax - overlapMin >= 0.45;
          const uBridgeMin = Math.max(-baseEdgeHalf, baseEdgeHalf - Math.max(0.95, stairW));
          const needsReturnBridge = servedStories.includes(s) && !fitsGateDirectly && uFlightTop >= baseEdgeHalf - 0.45;

          if (servedStories.includes(s) && fitsGateDirectly) {
            addDeckGate(s, inputs.stairPlacement, overlapMin, overlapMax);
          }

          if (needsReturnBridge) {
            // Add parallel return walkway strip & cross-bridge back to the platform corner gate
            const [rw1x, rw1z] = toWorldSeq(uBridgeMin, walkStripW);
            const [rw2x, rw2z] = toWorldSeq(uLandEnd, walkStripW * 2);
            const { beamTopY: rwBeamTopY } = addRectSteelLanding(
              Math.min(rw1x, rw2x),
              Math.max(rw1x, rw2x),
              Math.min(rw1z, rw2z),
              Math.max(rw1z, rw2z),
              topY
            );
            const [cb1x, cb1z] = toWorldSeq(uBridgeMin, 0);
            const [cb2x, cb2z] = toWorldSeq(baseEdgeHalf, walkStripW);
            addRectSteelLanding(
              Math.min(cb1x, cb2x),
              Math.max(cb1x, cb2x),
              Math.min(cb1z, cb2z),
              Math.max(cb1z, cb2z),
              topY
            );
            [uBridgeMin + 0.05, uLandEnd - 0.05].forEach((uc) => {
              const [cx, cz] = toWorldSeq(uc, walkStripW * 2 - 0.05);
              addLandingSupportColumn(cx, cz, rwBeamTopY);
            });
            addDeckGate(s, inputs.stairPlacement, uBridgeMin, baseEdgeHalf);

            if (inputs.includeHandrails) {
              const outBridgeN = walkStripW * 2 - 0.03;
              const [ro1, rz1] = toWorldSeq(uBridgeMin + 0.02, outBridgeN);
              const [ro2, rz2] = toWorldSeq(uLandEnd - 0.02, outBridgeN);
              addRailSegmentAtY(ro1, rz1, ro2, rz2, topY);
              const [rb1, rbz1] = toWorldSeq(uBridgeMin + 0.02, -0.03);
              addRailSegmentAtY(rb1, rbz1, ro1, rz1, topY);
              const [re1, rez1] = toWorldSeq(uLandEnd - 0.02, walkStripW - 0.03);
              addRailSegmentAtY(re1, rez1, ro2, rz2, topY);
              const [ri1, riz1] = toWorldSeq(baseEdgeHalf, walkStripW - 0.03);
              const [ri2, riz2] = toWorldSeq(uFlightTop + 0.02, walkStripW - 0.03);
              addRailSegmentAtY(ri1, riz1, ri2, riz2, topY);
            }
          }

          if (inputs.includeHandrails) {
            const outN = walkStripW - 0.03;
            const inN = -0.03;
            if (!needsReturnBridge) {
              const [ox1, oz1] = toWorldSeq(uFlightTop + 0.02, outN);
              const [ox2, oz2] = toWorldSeq(uLandEnd - 0.02, outN);
              addRailSegmentAtY(ox1, oz1, ox2, oz2, topY);
            }

            if (fitsGateDirectly) {
              const [sx1, sz1] = toWorldSeq(uFlightTop + 0.02, inN);
              const [sx2, sz2] = toWorldSeq(uFlightTop + 0.02, 0.04);
              addRailSegmentAtY(sx1, sz1, sx2, sz2, topY);
            }

            if (s === stairMaxServedStory) {
              const [ex1, ez1] = toWorldSeq(uLandEnd - 0.02, inN);
              const [ex2, ez2] = toWorldSeq(uLandEnd - 0.02, outN);
              addRailSegmentAtY(ex1, ez1, ex2, ez2, topY);
            }
            if (!servedStories.includes(s) || needsReturnBridge) {
              const innerRailStartU = needsReturnBridge ? Math.max(uFlightTop + 0.02, baseEdgeHalf) : uFlightTop + 0.02;
              if (uLandEnd - 0.02 - innerRailStartU > 0.1) {
                const [ix1, iz1] = toWorldSeq(innerRailStartU, 0.03);
                const [ix2, iz2] = toWorldSeq(uLandEnd - 0.02, 0.03);
                addRailSegmentAtY(ix1, iz1, ix2, iz2, topY);
              }
            }
          }
        }
        void railEdgeLine;
      }
    }

    // 2C. Per-Story Perimeter Guardrails (aligned flush at railHalfX/railHalfZ, opening ONLY on served stair gates)
    if (inputs.includeHandrails) {
      for (let story = 1; story <= storiesCount; story++) {
        const storyBeamTopY = story * Hy;
        const storyCutouts = allResolvedCutouts.filter((c) => c.breachedStories.includes(story));
        const storyCutRects = storyCutouts.map((c) => ({ c, wr: getWorldCutRect(c) }));
        const gy = (wx: number, wz: number) => storyBeamTopY + deckThickness + stringerH + getFloorDeltaY(wx, wz);

        const drawSegmentedEdgeRail = (
          axis: 'x' | 'z',
          fixedCoord: number,
          minT: number,
          maxT: number,
          rawGaps: [number, number][]
        ) => {
          const clampedGaps = rawGaps
            .map(([a, b]): [number, number] => [Math.max(minT, Math.min(a, b)), Math.min(maxT, Math.max(a, b))])
            .filter(([a, b]) => b - a > 0.03)
            .sort((g1, g2) => g1[0] - g2[0]);
          const mergedGaps: [number, number][] = [];
          for (const g of clampedGaps) {
            const last = mergedGaps[mergedGaps.length - 1];
            if (last && g[0] <= last[1] + 0.02) {
              last[1] = Math.max(last[1], g[1]);
            } else {
              mergedGaps.push([g[0], g[1]]);
            }
          }
          let cur = minT;
          const emitSpan = (s0: number, s1: number) => {
            if (s1 - s0 < 0.08) return;
            if (axis === 'x') {
              addRailSegment3D(s0, gy(s0, fixedCoord), fixedCoord, s1, gy(s1, fixedCoord), fixedCoord);
            } else {
              addRailSegment3D(fixedCoord, gy(fixedCoord, s0), s0, fixedCoord, gy(fixedCoord, s1), s1);
            }
          };
          for (const [g0, g1] of mergedGaps) {
            emitSpan(cur, g0);
            cur = Math.max(cur, g1);
          }
          emitSpan(cur, maxT);
        };

        if (isCustomDrawnPoly && drawnPts) {
          const stairEdgeIdx = Math.max(0, Math.min(drawnPts.length - 1, inputs.drawnTopFrame?.stairEdgeIndex ?? 1));
          const gatesForStory = storyDeckGates[story] || [];
          for (let i = 0; i < drawnPts.length; i++) {
            const a = drawnPts[i];
            const b = drawnPts[(i + 1) % drawnPts.length];
            const wx1 = toDrawnWX(a.x);
            const wz1 = toDrawnWZ(a.z);
            const wx2 = toDrawnWX(b.x);
            const wz2 = toDrawnWZ(b.z);
            const eLen = Math.hypot(wx2 - wx1, wz2 - wz1);
            if (eLen < 0.1) continue;

            // Check if this polygon edge lies on any bounding side opened by multi-level stair gates
            const matchingSide: StairPlacement | null =
              Math.abs(wz1 - railHalfZ) < 0.25 && Math.abs(wz2 - railHalfZ) < 0.25
                ? 'front_side'
                : Math.abs(wz1 + railHalfZ) < 0.25 && Math.abs(wz2 + railHalfZ) < 0.25
                ? 'rear_side'
                : Math.abs(wx1 - railHalfX) < 0.25 && Math.abs(wx2 - railHalfX) < 0.25
                ? 'right_end'
                : Math.abs(wx1 + railHalfX) < 0.25 && Math.abs(wx2 + railHalfX) < 0.25
                ? 'left_end'
                : null;

            const sideGaps = matchingSide ? gatesForStory.filter((g) => g.side === matchingSide) : [];
            if (sideGaps.length > 0 && servedStories.includes(story)) {
              const alongX = matchingSide === 'front_side' || matchingSide === 'rear_side';
              const c1 = alongX ? wx1 : wz1;
              const c2 = alongX ? wx2 : wz2;
              const minC = Math.min(c1, c2);
              const maxC = Math.max(c1, c2);
              subtractIntervals(
                minC,
                maxC,
                sideGaps.map((g): [number, number] => [g.gMin, g.gMax])
              ).forEach(([s0, s1]) => {
                const t0 = Math.abs(c2 - c1) > 0.01 ? (s0 - c1) / (c2 - c1) : 0;
                const t1 = Math.abs(c2 - c1) > 0.01 ? (s1 - c1) / (c2 - c1) : 1;
                addRailSegmentAtY(
                  wx1 + (wx2 - wx1) * t0,
                  wz1 + (wz2 - wz1) * t0,
                  wx1 + (wx2 - wx1) * t1,
                  wz1 + (wz2 - wz1) * t1,
                  storyBeamTopY + deckThickness
                );
              });
            } else if (stairMaxServedStory === 1 && i === stairEdgeIdx && servedStories.includes(story)) {
              if (eLen > gateSpan + 0.3) {
                const ux = (wx2 - wx1) / eLen;
                const uz = (wz2 - wz1) / eLen;
                const gStart = (eLen - gateSpan) / 2;
                const gEnd = (eLen + gateSpan) / 2;
                addRailSegmentAtY(wx1, wz1, wx1 + ux * gStart, wz1 + uz * gStart, storyBeamTopY + deckThickness);
                addRailSegmentAtY(wx1 + ux * gEnd, wz1 + uz * gEnd, wx2, wz2, storyBeamTopY + deckThickness);
              }
            } else {
              addRailSegmentAtY(wx1, wz1, wx2, wz2, storyBeamTopY + deckThickness);
            }
          }
        } else {
          const gatesForStory = storyDeckGates[story] || [];
          const rearGaps: [number, number][] = gatesForStory
            .filter((g) => g.side === 'rear_side')
            .map((g): [number, number] => [g.gMin, g.gMax]);
          storyCutRects.filter(({ c }) => c.touchesRear).forEach(({ wr }) => rearGaps.push([wr.bx1, wr.bx2]));
          drawSegmentedEdgeRail('x', -railHalfZ, -railHalfX, railHalfX, rearGaps);

          const frontGaps: [number, number][] = gatesForStory
            .filter((g) => g.side === 'front_side')
            .map((g): [number, number] => [g.gMin, g.gMax]);
          storyCutRects.filter(({ c }) => c.touchesFront).forEach(({ wr }) => frontGaps.push([wr.bx1, wr.bx2]));
          drawSegmentedEdgeRail('x', railHalfZ, -railHalfX, railHalfX, frontGaps);

          const leftGaps: [number, number][] = gatesForStory
            .filter((g) => g.side === 'left_end')
            .map((g): [number, number] => [g.gMin, g.gMax]);
          storyCutRects.filter(({ c }) => c.touchesLeft).forEach(({ wr }) => leftGaps.push([wr.bz1, wr.bz2]));
          drawSegmentedEdgeRail('z', -railHalfX, -railHalfZ, railHalfZ, leftGaps);

          const rightGaps: [number, number][] = gatesForStory
            .filter((g) => g.side === 'right_end')
            .map((g): [number, number] => [g.gMin, g.gMax]);
          storyCutRects.filter(({ c }) => c.touchesRight).forEach(({ wr }) => rightGaps.push([wr.bz1, wr.bz2]));
          drawSegmentedEdgeRail('z', railHalfX, -railHalfZ, railHalfZ, rightGaps);
        }
      }
    }

    // 3D Equipment Silhouettes for ALL Active Cutouts (scaled by equipmentHeightMeters & positioned by breachScope)
    allResolvedCutouts.forEach((c) => {
      if (!c.showEquipmentGhost) return;
      const equipMat = new THREE.MeshPhysicalMaterial({
        color: 0xe2e8f0,
        metalness: 0.72,
        roughness: 0.25,
        transparent: true,
        opacity: 0.42,
        wireframe: wireframeMode,
      });
      const wr = getWorldCutRect(c);
      const equipH = Math.max(0.5, c.equipmentHeightMeters || totalHeightY + 1.2);
      // If single upper layer only (e.g. multi-head weigher suspended at Story 2), position around that layer
      const equipBaseY =
        c.breachScope === 'single_layer' && c.minBreachedStory > 1
          ? Math.max(0.2, (c.minBreachedStory - 0.55) * Hy)
          : 0.05;

      if (c.isCircular) {
        const cylR = Math.max(0.1, c.radius - 0.06);
        const coneH = Math.min(equipH * 0.34, cylR * 1.45);
        const bodyH = Math.max(0.25, equipH - coneH);
        const coneCenterY = equipBaseY + coneH * 0.5;
        const bodyCenterY = equipBaseY + coneH + bodyH * 0.5;

        const siloBody = new THREE.Mesh(
          new THREE.CylinderGeometry(cylR, cylR, bodyH, 28),
          equipMat
        );
        siloBody.position.set(wr.wx, bodyCenterY, wr.wz);
        platformGroup.add(siloBody);

        const coneHopper = new THREE.Mesh(
          new THREE.ConeGeometry(cylR, coneH, 28),
          equipMat
        );
        coneHopper.rotation.x = Math.PI;
        coneHopper.position.set(wr.wx, coneCenterY, wr.wz);
        platformGroup.add(coneHopper);
      } else {
        const bw = Math.max(0.15, wr.ox2 - wr.ox1 - 0.08);
        const bd = Math.max(0.15, wr.oz2 - wr.oz1 - 0.08);
        const bx = (wr.ox1 + wr.ox2) / 2;
        const bz = (wr.oz1 + wr.oz2) / 2;
        const funnelH = Math.min(equipH * 0.34, Math.min(bw, bd) * 0.9);
        const bodyH = Math.max(0.25, equipH - funnelH);

        const weigherBody = new THREE.Mesh(new THREE.BoxGeometry(bw, bodyH, bd), equipMat);
        weigherBody.position.set(bx, equipBaseY + funnelH + bodyH * 0.5, bz);
        platformGroup.add(weigherBody);

        const funnel = new THREE.Mesh(
          new THREE.CylinderGeometry(Math.min(bw, bd) * 0.45, Math.min(bw, bd) * 0.14, funnelH, 8),
          equipMat
        );
        funnel.position.set(bx, equipBaseY + funnelH * 0.5, bz);
        platformGroup.add(funnel);
      }
    });

    // 6. Remote Masses / Equipment Load Blocks across Assigned Story Decks
    const remoteMassList =
      inputs.remoteMasses && inputs.remoteMasses.length > 0
        ? inputs.remoteMasses
        : inputs.remoteMass
        ? [inputs.remoteMass]
        : [];

    remoteMassList.forEach((rm) => {
      if (!rm?.enabled || rm.massKg <= 0) return;
      const targetStory = Math.max(1, Math.min(storiesCount, Math.round(rm.storyLevel || storiesCount)));
      const rmXWorld = -Lx / 2 + Math.max(0, Math.min(Lx, rm.positionXMeters));
      const rmZWorld = -Dz / 2 + Math.max(0, Math.min(Dz, rm.positionZMeters));
      const rmDeckTopY = targetStory * Hy + deckThickness + stringerH + getFloorDeltaY(rmXWorld, rmZWorld);
      const fw = Math.max(0.15, Math.min(Lx, rm.footprintXMeters || 0.7));
      const fd = Math.max(0.15, Math.min(Dz, rm.footprintZMeters || 0.7));
      const isDead = rm.loadCategory === 'dead_gk';

      if (rm.frameConfig?.enabled) {
        const fc = rm.frameConfig;
        const frameH = Math.max(0.25, Math.min(2.2, fc.frameHeightMeters || 0.65));
        const legW = Math.max(0.035, Math.min(0.18, (fc.legWidthMm || 65) / 1000));
        const shapes = fc.legShapes || ['square_shs', 'square_shs', 'square_shs', 'square_shs'];

        const xL = THREE.MathUtils.clamp(rmXWorld - fw / 2, -Lx / 2, Lx / 2);
        const xR = THREE.MathUtils.clamp(rmXWorld + fw / 2, -Lx / 2, Lx / 2);
        const zR = THREE.MathUtils.clamp(rmZWorld - fd / 2, -Dz / 2, Dz / 2);
        const zF = THREE.MathUtils.clamp(rmZWorld + fd / 2, -Dz / 2, Dz / 2);
        const cx = (xL + xR) / 2;
        const cz = (zR + zF) / 2;
        const spanX = Math.max(0.12, xR - xL);
        const spanZ = Math.max(0.12, zF - zR);

        const legCoords: [number, number][] = [
          [xL, zR], // Leg 1: Rear-Left
          [xR, zR], // Leg 2: Rear-Right
          [xL, zF], // Leg 3: Front-Left
          [xR, zF], // Leg 4: Front-Right
        ];

        const legBaseYs = legCoords.map(([lx, lz]) => targetStory * Hy + deckThickness + stringerH + getFloorDeltaY(lx, lz));
        const frameTopY = Math.max(...legBaseYs) + frameH;
        const frameSteelMat = colMat;
        const isolatorMat = railYellowMat;
        const troughMat = isDead ? remoteDeadMat : remoteLiveMat;
        const padMat = isDead ? remoteDeadMat : remoteLiveMat;

        // 1. Render all 4 shaped legs & foot point-load pads (self-leveling to sloped floor!)
        legCoords.forEach(([lx, lz], legIdx) => {
          const shape = shapes[legIdx] || 'square_shs';
          const legBaseY = legBaseYs[legIdx];
          const legH = Math.max(0.12, frameTopY - legBaseY);

          if (shape === 'circular_chs') {
            const rad = legW * 0.52;
            const legMesh = new THREE.Mesh(
              new THREE.CylinderGeometry(rad, rad, legH, 16),
              frameSteelMat
            );
            legMesh.position.set(lx, legBaseY + legH / 2, lz);
            legMesh.castShadow = true;
            platformGroup.add(legMesh);

            const footPad = new THREE.Mesh(
              new THREE.CylinderGeometry(rad * 1.6, rad * 1.6, 0.02, 16),
              padMat
            );
            footPad.position.set(lx, legBaseY + 0.01, lz);
            platformGroup.add(footPad);
          } else if (shape === 'rectangular_rhs') {
            const legMesh = new THREE.Mesh(
              new THREE.BoxGeometry(legW * 1.45, legH, legW * 0.8),
              frameSteelMat
            );
            legMesh.position.set(lx, legBaseY + legH / 2, lz);
            legMesh.castShadow = true;
            platformGroup.add(legMesh);

            const footPad = new THREE.Mesh(
              new THREE.BoxGeometry(legW * 2.1, 0.02, legW * 1.4),
              padMat
            );
            footPad.position.set(lx, legBaseY + 0.01, lz);
            platformGroup.add(footPad);
          } else if (shape === 'angle_channel') {
            const flThick = Math.max(0.012, legW * 0.22);
            const webA = new THREE.Mesh(
              new THREE.BoxGeometry(legW, legH, flThick),
              frameSteelMat
            );
            webA.position.set(lx, legBaseY + legH / 2, lz - legW * 0.35);
            webA.castShadow = true;
            platformGroup.add(webA);

            const webB = new THREE.Mesh(
              new THREE.BoxGeometry(flThick, legH, legW),
              frameSteelMat
            );
            webB.position.set(lx - legW * 0.35, legBaseY + legH / 2, lz);
            webB.castShadow = true;
            platformGroup.add(webB);

            const footPad = new THREE.Mesh(
              new THREE.BoxGeometry(legW * 1.6, 0.02, legW * 1.6),
              padMat
            );
            footPad.position.set(lx, legBaseY + 0.01, lz);
            platformGroup.add(footPad);
          } else if (shape === 'spring_isolator') {
            const isoH = Math.min(0.14, legH * 0.32);
            const postH = Math.max(0.08, legH - isoH);
            const post = new THREE.Mesh(
              new THREE.CylinderGeometry(legW * 0.45, legW * 0.45, postH, 14),
              frameSteelMat
            );
            post.position.set(lx, legBaseY + isoH + postH / 2, lz);
            post.castShadow = true;
            platformGroup.add(post);

            const springBody = new THREE.Mesh(
              new THREE.CylinderGeometry(legW * 0.68, legW * 0.68, isoH, 14),
              isolatorMat
            );
            springBody.position.set(lx, legBaseY + isoH / 2, lz);
            springBody.castShadow = true;
            platformGroup.add(springBody);

            const footPad = new THREE.Mesh(
              new THREE.CylinderGeometry(legW * 0.9, legW * 0.9, 0.02, 14),
              padMat
            );
            footPad.position.set(lx, legBaseY + 0.01, lz);
            platformGroup.add(footPad);
          } else {
            // square_shs
            const legMesh = new THREE.Mesh(
              new THREE.BoxGeometry(legW, legH, legW),
              frameSteelMat
            );
            legMesh.position.set(lx, legBaseY + legH / 2, lz);
            legMesh.castShadow = true;
            platformGroup.add(legMesh);

            const footPad = new THREE.Mesh(
              new THREE.BoxGeometry(legW * 1.75, 0.02, legW * 1.75),
              padMat
            );
            footPad.position.set(lx, legBaseY + 0.01, lz);
            platformGroup.add(footPad);
          }

          if (showVectors) {
            const legArrowLen = Math.min(0.75, 0.42 + rm.massKg / 4500);
            const legArrow = new THREE.ArrowHelper(
              new THREE.Vector3(0, -1, 0),
              new THREE.Vector3(lx, frameTopY + legArrowLen + 0.16, lz),
              legArrowLen,
              isDead ? 0xf43f5e : 0xf59e0b,
              0.16,
              0.095
            );
            platformGroup.add(legArrow);
          }
        });

        // 2. Top Perimeter Frame Rails + Center Bracing
        const railSize = Math.max(0.045, legW * 0.85);
        addBar(new THREE.Vector3(xL, frameTopY, zR), new THREE.Vector3(xR, frameTopY, zR), railSize, darkSteelMat, false);
        addBar(new THREE.Vector3(xL, frameTopY, zF), new THREE.Vector3(xR, frameTopY, zF), railSize, darkSteelMat, false);
        addBar(new THREE.Vector3(xL, frameTopY, zR), new THREE.Vector3(xL, frameTopY, zF), railSize, darkSteelMat, false);
        addBar(new THREE.Vector3(xR, frameTopY, zR), new THREE.Vector3(xR, frameTopY, zF), railSize, darkSteelMat, false);
        addBar(new THREE.Vector3(cx, frameTopY, zR), new THREE.Vector3(cx, frameTopY, zF), railSize * 0.8, darkSteelMat, false);

        // 3. Optional Vibratory Conveyor Trough + Twin Motor Exciter Unit
        if (fc.includeConveyorTrough !== false) {
          const troughLen = Math.min(Lx + 0.45, spanX + 0.35);
          const troughW = Math.max(0.22, spanZ * 0.92);
          const bedH = 0.05;
          const wallH = 0.22;
          const bedY = frameTopY + railSize * 0.6 + bedH / 2;

          const bed = new THREE.Mesh(new THREE.BoxGeometry(troughLen, bedH, troughW), troughMat);
          bed.position.set(cx, bedY, cz);
          bed.castShadow = true;
          bed.receiveShadow = true;
          platformGroup.add(bed);

          [-troughW / 2 + 0.015, troughW / 2 - 0.015].forEach((zOff) => {
            const wall = new THREE.Mesh(new THREE.BoxGeometry(troughLen, wallH, 0.025), troughMat);
            wall.position.set(cx, bedY + wallH / 2, cz + zOff);
            wall.castShadow = true;
            platformGroup.add(wall);
          });

          // Twin rotary vibratory exciter drive motors mounted near biased end
          const biasNorm = ((fc.longitudinalBiasPct ?? 50) - 50) / 50; // >0 => heavier on -X side
          const motorX = cx - biasNorm * (troughLen * 0.24);
          const motorCyl = new THREE.Mesh(
            new THREE.CylinderGeometry(0.085, 0.085, troughW + 0.14, 16),
            isolatorMat
          );
          motorCyl.rotation.x = Math.PI / 2;
          motorCyl.position.set(motorX, frameTopY - 0.04, cz);
          motorCyl.castShadow = true;
          platformGroup.add(motorCyl);
        }
      } else {
        const fh = THREE.MathUtils.clamp(0.32 + rm.massKg / 3500, 0.35, 0.95);
        const rmMesh = new THREE.Mesh(
          new THREE.BoxGeometry(fw, fh, fd),
          isDead ? remoteDeadMat : remoteLiveMat
        );
        rmMesh.position.set(rmXWorld, rmDeckTopY + fh / 2, rmZWorld);
        rmMesh.castShadow = true;
        rmMesh.receiveShadow = true;
        platformGroup.add(rmMesh);

        if (showVectors) {
          const arrowLen = Math.min(0.95, 0.55 + rm.massKg / 3000);
          const downArrow = new THREE.ArrowHelper(
            new THREE.Vector3(0, -1, 0),
            new THREE.Vector3(rmXWorld, rmDeckTopY + fh + arrowLen + 0.1, rmZWorld),
            arrowLen,
            isDead ? 0xf43f5e : 0xf59e0b,
            0.22,
            0.13
          );
          platformGroup.add(downArrow);
        }
      }
    });

    // 7. Ground Reaction Force Vectors for All Support Legs
    if (showVectors) {
      const maxR = Math.max(1, results.maxCornerReactionKn);
      const addReaction = (x: number, z: number, rKn: number) => {
        const len = 0.38 + 0.65 * (rKn / maxR);
        const arrow = new THREE.ArrowHelper(
          new THREE.Vector3(0, 1, 0),
          new THREE.Vector3(x, 0.02, z),
          len,
          0x10b981,
          0.18,
          0.10
        );
        platformGroup.add(arrow);
      };
      legPositions.forEach(({ wx: lx, wz: lz, reactionUlsKn }) => {
        const rEst = reactionUlsKn > 0 ? reactionUlsKn : Math.max(results.reactionIntermediateMaxKn, results.maxCornerReactionKn * 0.75);
        addReaction(lx, lz, rEst);
      });
    }

    // Collect solid structural steel/deck meshes before appending weld markers
    const structuralPickMeshes: THREE.Object3D[] = [];
    platformGroup.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        const mat = Array.isArray(m.material) ? m.material[0] : m.material;
        if (mat && !(mat as THREE.Material).transparent) {
          structuralPickMeshes.push(m);
        }
      }
    });
    const weldPickMeshes: THREE.Object3D[] = [];

    // 8. 3D Weld Heat Map, Weld Map Thermal Collars & ISO 2553 Symbol Sprites
    const showSymbolsEnabled = inputs.weldMapping?.showWeldSymbols !== false;
    if ((showWeldHeatMap || showWeldMap) && results.weldHeatNodes && results.weldHeatNodes.length > 0) {
      const colorMode = showWeldMap
        ? inputs.weldMapping?.colorMode || 'category'
        : 'utilization_heat';

      results.weldHeatNodes.forEach((node) => {
        const wx = -Lx / 2 + node.x;
        const wy = node.y;
        const wz = -Dz / 2 + node.z;
        const isSelected = selectedWeldId === node.id;
        const accentHex = getWeldMapColorHex(node, colorMode);
        const nodeCol = new THREE.Color(isSelected ? '#ffffff' : accentHex);
        const intensityScale = THREE.MathUtils.clamp(
          0.75 + node.utilization * 0.6 + (isSelected ? 0.35 : 0),
          0.75,
          1.75
        );
        const coreR = (node.category === 'flange_splice' ? 0.085 : 0.075) * intensityScale;

        const coreGeo = new THREE.SphereGeometry(coreR, 14, 10);
        const coreMat = new THREE.MeshBasicMaterial({ color: nodeCol });
        const coreMesh = new THREE.Mesh(coreGeo, coreMat);
        coreMesh.position.set(wx, wy, wz);
        coreMesh.userData.weldNodeId = node.id;
        platformGroup.add(coreMesh);
        weldPickMeshes.push(coreMesh);

        const haloGeo = new THREE.SphereGeometry(coreR * (isSelected ? 2.4 : 1.95), 14, 10);
        const haloMat = new THREE.MeshBasicMaterial({
          color: nodeCol,
          transparent: true,
          opacity: isSelected ? 0.52 : node.utilization > 0.75 ? 0.38 : 0.24,
          depthWrite: false,
        });
        const haloMesh = new THREE.Mesh(haloGeo, haloMat);
        haloMesh.position.set(wx, wy, wz);
        platformGroup.add(haloMesh);

        const collarGeo = new THREE.TorusGeometry(coreR * 1.45, isSelected ? 0.02 : 0.014, 8, 20);
        collarGeo.rotateX(Math.PI / 2);
        const collarMat = new THREE.MeshBasicMaterial({ color: nodeCol });
        const collarMesh = new THREE.Mesh(collarGeo, collarMat);
        collarMesh.position.set(wx, wy, wz);
        collarMesh.userData.weldNodeId = node.id;
        platformGroup.add(collarMesh);
        weldPickMeshes.push(collarMesh);

        if (showSymbolsEnabled || isSelected) {
          const canvas = createWeldSymbolTagCanvas(node, showSymbolsEnabled, isSelected, accentHex);
          const tex = new THREE.CanvasTexture(canvas);
          tex.colorSpace = THREE.SRGBColorSpace;
          const sprMat = new THREE.SpriteMaterial({
            map: tex,
            transparent: true,
            depthTest: false,
            depthWrite: false,
          });
          const sprite = new THREE.Sprite(sprMat);
          sprite.position.set(wx, wy + (isSelected ? 0.36 : 0.28), wz);
          const sx = isSelected ? 0.92 : 0.68;
          const sy = isSelected ? 0.345 : 0.255;
          sprite.scale.set(sx, sy, 1);
          sprite.renderOrder = isSelected ? 30 : 12;
          sprite.userData.weldNodeId = node.id;
          platformGroup.add(sprite);
          weldPickMeshes.push(sprite);
        }
      });
    }

    structuralPickMeshesRef.current = structuralPickMeshes;
    weldPickMeshesRef.current = weldPickMeshes;

    requestRender();
  }, [inputs, results, customSections, showStressColor, showWeldHeatMap, showWeldMap, selectedWeldId, showVectors, wireframeMode]);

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

      {isPlacingWeld && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 bg-syspal-red text-white px-3.5 py-2 rounded-xl shadow-lg border border-rose-300 flex items-center gap-2.5 text-xs font-bold">
          <Crosshair className="w-4 h-4 shrink-0 animate-pulse" />
          <span>Click any beam, column, cutout or baseplate on the 3D platform to place an additional weld</span>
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

      {/* Minimal Top-Left Spec Overlay */}
      <div className="absolute top-3 left-3 z-10 pointer-events-none bg-slate-900/90 border border-slate-700/80 rounded-lg px-3 py-2 text-xs text-slate-100">
        <div className="font-bold tracking-tight text-white">
          3D {results.storiesCount > 1 ? `${results.storiesCount}-Story ` : ''}{results.legsCount}-Leg Platform · {inputs.platformLengthMeters.toFixed(1)}m × {inputs.platformDepthMeters.toFixed(1)}m × {results.totalPlatformHeightMeters.toFixed(1)}m High
        </div>
        <div className="text-[11px] font-mono text-slate-300 mt-0.5">
          {results.materialDisplayName.split('(')[0].trim()} · Pitch {results.effectiveBeamSpanMeters.toFixed(2)}m · {results.resolvedBoxSupportPositionsMeters.length}× Top Box
          {inputs.floorStringerConfig?.enabled ? ` · ${inputs.floorStringerConfig.floorAngleDeg}° Tread (${results.stringerSectionSummary})` : ''}
          {' '}· {results.stairNumberOfSteps} Steps/Flight ({inputs.stairAngleDeg}°)
          {inputs.includeTopLanding
            ? ` + ${results.effectiveLandingDepthMeters.toFixed(1)}m Landing${
                inputs.stairFlightDirection !== 'straight' ? ' (90° Side-by-Side)' : ''
              }`
            : ''}
          {inputs.cutout?.enabled
            ? ` · Cutout: ${inputs.cutout.label || (inputs.cutout.shape === 'circular' ? 'Silo' : 'Weigher')}`
            : ''}{' '}
          {results.activeRemoteMassCount > 0
            ? ` · ${results.activeRemoteMassCount} Mass${results.activeRemoteMassCount > 1 ? 'es' : ''} (${results.remoteMassKg} kg)`
            : ''}{' '}
          · Drag to orbit
        </div>
      </div>

      {webglError && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950 text-slate-200 p-6 text-center">
          <p className="text-sm font-semibold">{webglError}</p>
        </div>
      )}

      {/* Weld Map / Weld Heat Map HUD */}
      {(showWeldHeatMap || showWeldMap) && (
        <div className="absolute top-3 right-3 z-10 pointer-events-none bg-slate-900/95 border border-orange-500/40 rounded-lg px-3 py-2.5 text-[11px] text-slate-100 shadow-lg w-60">
          <div className="flex items-center justify-between font-bold text-orange-300 mb-1">
            <span className="inline-flex items-center gap-1">
              {showWeldMap ? (
                <MapPin className="w-3.5 h-3.5 text-cyan-400" />
              ) : (
                <Flame className="w-3.5 h-3.5 text-orange-400" />
              )}
              <span>{showWeldMap ? 'Weld Map Overlay' : 'Weld Heat Map'}</span>
            </span>
            <span className="font-mono text-white">
              {(results.weldHeatNodes || []).length} Joints · Peak {((results.maxWeldUtilization || 0) * 100).toFixed(0)}%
            </span>
          </div>
          {showWeldMap && (inputs.weldMapping?.colorMode || 'category') !== 'utilization_heat' ? (
            <div className="text-[10px] text-slate-300 space-y-1 my-1">
              {(inputs.weldMapping?.colorMode || 'category') === 'category' && (
                <div className="grid grid-cols-2 gap-1">
                  <span className="text-red-300">● Beam-to-Leg</span>
                  <span className="text-sky-300">● Baseplate</span>
                  <span className="text-amber-300">● Flange Splice</span>
                  <span className="text-emerald-300">● Stair / Box</span>
                </div>
              )}
              {(inputs.weldMapping?.colorMode || 'category') === 'process' && (
                <div className="grid grid-cols-2 gap-1">
                  <span className="text-sky-300">● 135 MIG/MAG</span>
                  <span className="text-purple-300">● 141 TIG</span>
                  <span className="text-amber-300">● 136 FCAW</span>
                  <span className="text-rose-300">● 111 MMA</span>
                </div>
              )}
              {(inputs.weldMapping?.colorMode || 'category') === 'throat_size' && (
                <div className="text-slate-300">
                  Color by throat <span className="font-mono">a</span> (3mm cyan → 8mm+ crimson)
                </div>
              )}
            </div>
          ) : (
            <>
              <div
                className="h-2.5 w-full rounded-full border border-slate-700"
                style={{
                  background:
                    'linear-gradient(90deg, #0284c7 0%, #06b6d4 22%, #10b981 50%, #f59e0b 78%, #ef4444 100%)',
                }}
              />
              <div className="flex justify-between text-[9px] font-mono text-slate-400 mt-1">
                <span>0% Cool</span>
                <span>50%</span>
                <span>80%</span>
                <span>100%+</span>
              </div>
            </>
          )}
          <div className="mt-1.5 pt-1.5 border-t border-slate-800 text-[10px] text-slate-300 space-y-0.5">
            <div className="flex justify-between">
              <span className="text-slate-400">Critical Joint:</span>
              <span className="font-semibold text-white truncate max-w-[125px]" title={results.criticalWeldLabel}>
                {results.criticalWeldLabel || 'Beam-to-Leg'}
              </span>
            </div>
            <div className="flex justify-between font-mono">
              <span className="text-slate-400">fvw,d Limit:</span>
              <span className="text-emerald-300">{results.weldResistanceMpa ?? 230} MPa</span>
            </div>
          </div>
        </div>
      )}

      {/* Collapsible Bottom Control Dock */}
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
          <div className="w-full bg-slate-900/95 border border-slate-700 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs text-slate-100 shadow-lg">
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

            {onLegsQuantityChange && (
              <div className="flex items-center gap-1.5 bg-slate-800 border border-slate-700 px-2.5 py-1 rounded-lg">
                <label htmlFor="viewport-legs-qty" className="text-[11px] font-semibold text-slate-300 whitespace-nowrap">
                  Legs:
                </label>
                <NumericInput
                  id="viewport-legs-qty"
                  integer
                  min={4}
                  max={100}
                  step={1}
                  value={results.legsCount || inputs.legsQuantity || 4}
                  onChangeValue={onLegsQuantityChange}
                  className="w-14 px-1.5 py-0.5 text-xs font-mono font-bold text-center bg-slate-950 text-white border border-slate-600 rounded focus:outline-none focus:border-syspal-red"
                />
              </div>
            )}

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
              <button
                type="button"
                onClick={() => setShowWeldMap(!showWeldMap)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1 ${
                  showWeldMap
                    ? 'bg-cyan-950 text-cyan-300 border-cyan-500'
                    : 'bg-slate-800 text-slate-300 border-slate-700'
                }`}
              >
                <MapPin className="w-3 h-3" />
                <span>Weld Map</span>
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
                Force Vectors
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
