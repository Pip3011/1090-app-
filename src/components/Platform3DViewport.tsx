import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { AccessPlatform3DInputs, AccessPlatform3DResults, SteelSection } from '../types';
import { STANDARD_SECTIONS, STEEL_GRADES } from '../data/steelSections';
import { Eye, EyeOff, RotateCcw } from 'lucide-react';

interface Platform3DViewportProps {
  inputs: AccessPlatform3DInputs;
  results: AccessPlatform3DResults;
  customSections: SteelSection[];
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
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 512, 512);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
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
    ctx.strokeStyle = 'rgba(99, 102, 241, 0.22)';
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
    }
  });
}

export const Platform3DViewport: React.FC<Platform3DViewportProps> = ({
  inputs,
  results,
  customSections,
  onLegsQuantityChange,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [showStressColor, setShowStressColor] = useState(true);
  const [showVectors, setShowVectors] = useState(true);
  const [wireframeMode, setWireframeMode] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [legsDraft, setLegsDraft] = useState<string>(String(inputs.legsQuantity || 4));

  useEffect(() => {
    setLegsDraft(String(inputs.legsQuantity || 4));
  }, [inputs.legsQuantity]);

  const handleLegsDraftChange = (raw: string) => {
    setLegsDraft(raw);
    if (!onLegsQuantityChange) return;
    const parsed = parseInt(raw, 10);
    if (!Number.isNaN(parsed) && parsed >= 4) {
      onLegsQuantityChange(Math.min(100, parsed));
    }
  };

  const handleLegsDraftBlur = () => {
    if (!onLegsQuantityChange) return;
    const parsed = parseInt(legsDraft, 10);
    const normalized = Number.isNaN(parsed) ? 4 : Math.max(4, Math.min(100, parsed));
    onLegsQuantityChange(normalized);
    setLegsDraft(String(normalized));
  };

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
    scene.background = new THREE.Color(0x0b1120);
    scene.fog = new THREE.Fog(0x0b1120, 18, 48);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 120);
    camera.position.set(7.2, 4.8, 7.8);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI / 2 - 0.02;
    controls.minDistance = 2.2;
    controls.maxDistance = 30;
    controls.target.set(0, 1.4, 0);
    controls.update();

    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.78);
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

    const rimLight = new THREE.DirectionalLight(0x60a5fa, 0.85);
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
      const dist = Math.max(cur.platformLengthMeters, cur.platformDepthMeters + 2.0, cur.platformHeightMeters) * 1.4 + 2.8;
      const midY = cur.platformHeightMeters * 0.55;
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
    const colSec = allSections.find((s) => s.id === inputs.columnSectionId) || STANDARD_SECTIONS[8];
    const isStainless = inputs.useCustomMaterial
      ? !!inputs.customMaterial?.isStainlessOrAlloy
      : !!STEEL_GRADES[inputs.steelGrade]?.isStainless;

    const Lx = Math.max(1.2, inputs.platformLengthMeters);
    const Dz = Math.max(0.8, inputs.platformDepthMeters);
    const Hy = Math.max(0.5, inputs.platformHeightMeters);

    const beamD = Math.max(0.12, beamSec.depth / 1000);
    const beamW = Math.max(0.08, beamSec.width / 1000);
    const colD = Math.max(0.09, colSec.depth / 1000);
    const colW = Math.max(0.09, colSec.width / 1000);

    const maxBeamUtil = Math.max(results.beamBendingUtilization, results.beamShearUtilization, results.beamDeflectionUtilization);
    const beamColor = showStressColor
      ? maxBeamUtil > 1.0
        ? 0xef4444
        : maxBeamUtil > 0.78
        ? 0xf59e0b
        : 0x10b981
      : isStainless
      ? 0xd1d5db
      : 0x4f46e5;

    const colColor = showStressColor
      ? results.columnCombinedUtilization > 1.0
        ? 0xef4444
        : results.columnCombinedUtilization > 0.78
        ? 0xf59e0b
        : 0x3b82f6
      : isStainless
      ? 0xcbd5e1
      : 0x1e293b;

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

    const remoteMassMat = new THREE.MeshStandardMaterial({
      color: 0xe11d48,
      metalness: 0.35,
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

    const baseOffsetY = inputs.baseSupportType === 'heavy_duty_castors' ? 0.20 : 0.03;
    const beamTopY = Hy;
    const beamCenterY = beamTopY - beamD / 2;

    // 1. Variable Quantity Support Posts + Bases (4, 6, 8, 10, 12+ legs)
    const wheelGeo = new THREE.CylinderGeometry(0.095, 0.095, 0.07, 16);
    wheelGeo.rotateZ(Math.PI / 2);
    const padGeo = new THREE.BoxGeometry(0.32, 0.03, 0.32);

    const legsCount = Math.max(4, Math.min(100, Math.round(inputs.legsQuantity || 4)));
    const frontLegsCount = Math.ceil(legsCount / 2);
    const rearLegsCount = Math.floor(legsCount / 2);
    const legPositions: [number, number][] = [];

    for (let i = 0; i < frontLegsCount; i++) {
      const fx = frontLegsCount <= 1 ? 0 : -Lx / 2 + (i / (frontLegsCount - 1)) * Lx;
      legPositions.push([fx, Dz / 2]);
    }
    for (let i = 0; i < rearLegsCount; i++) {
      const rx = rearLegsCount <= 1 ? 0 : -Lx / 2 + (i / (rearLegsCount - 1)) * Lx;
      legPositions.push([rx, -Dz / 2]);
    }

    const colHeight = beamTopY - baseOffsetY;
    const colGeo =
      colSec.category === 'CHS'
        ? new THREE.CylinderGeometry(colD / 2, colD / 2, colHeight, 18)
        : new THREE.BoxGeometry(colW, colHeight, colD);

    legPositions.forEach(([cx, cz]) => {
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

    // 2. Longitudinal Front & Rear Main Beams (Extruded I-Beams)
    const iShape = createIBeamShape(
      beamD,
      beamW,
      Math.max(0.012, beamSec.webThickness / 1000),
      Math.max(0.016, beamSec.flangeThickness / 1000)
    );
    [-Dz / 2, Dz / 2].forEach((zPos) => {
      const geo = new THREE.ExtrudeGeometry(iShape, { depth: Lx, bevelEnabled: false, steps: 1 });
      geo.rotateY(Math.PI / 2);
      geo.translate(-Lx / 2, beamCenterY, zPos);
      const mesh = new THREE.Mesh(geo, beamMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      platformGroup.add(mesh);
    });

    // End Crossbeams & Intermediate Floor Joists
    [-Lx / 2, Lx / 2].forEach((xPos) => {
      const endGeo = new THREE.BoxGeometry(beamW * 0.85, beamD * 0.9, Dz);
      const endMesh = new THREE.Mesh(endGeo, darkSteelMat);
      endMesh.position.set(xPos, beamCenterY, 0);
      endMesh.castShadow = true;
      platformGroup.add(endMesh);
    });

    const numJoists = Math.max(0, Math.floor(Lx / 1.2) - 1);
    for (let j = 1; j <= numJoists; j++) {
      const jx = -Lx / 2 + (j / (numJoists + 1)) * Lx;
      const jGeo = new THREE.BoxGeometry(0.08, beamD * 0.72, Dz - 0.04);
      const jMesh = new THREE.Mesh(jGeo, darkSteelMat);
      jMesh.position.set(jx, beamCenterY + 0.02, 0);
      platformGroup.add(jMesh);
    }

    // 3. Platform Floor Grating Deck
    const deckThickness = 0.04;
    const deckGeo = new THREE.BoxGeometry(Lx + colW, deckThickness, Dz + colW);
    const deckMesh = new THREE.Mesh(deckGeo, deckMat);
    deckMesh.position.set(0, beamTopY + deckThickness / 2, 0);
    deckMesh.receiveShadow = true;
    deckMesh.castShadow = true;
    platformGroup.add(deckMesh);

    const deckTopY = beamTopY + deckThickness;

    // 4. Stairway & Optional Top Landing (Steps Going to Platform)
    const rawStairW = Math.max(0.6, Math.min(1.8, inputs.stairWidthMeters || 1.0));
    const edgeLen =
      inputs.stairPlacement === 'front_side' || inputs.stairPlacement === 'rear_side' ? Lx : Dz;
    const stairW = Math.min(rawStairW, Math.max(0.6, edgeLen - 0.08));
    const stairRun = results.stairHorizontalRunMeters;
    const nSteps = results.stairNumberOfSteps;

    // Edge basis vectors: uDir = tangent along edge (from - to +), nDir = outward normal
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
    const maxOffset = Math.max(0, edgeLen / 2 - stairW / 2);
    const edgeOffset =
      align === 'start' ? -maxOffset : align === 'end' ? maxOffset : 0;

    const gateCenterX = gateBaseX + uDirX * edgeOffset;
    const gateCenterZ = gateBaseZ + uDirZ * edgeOffset;

    const hasLanding = !!inputs.includeTopLanding;
    const flightDir = hasLanding ? inputs.stairFlightDirection || 'straight' : 'straight';
    const landD = hasLanding ? results.effectiveLandingDepthMeters || Math.max(stairW, 1.0) : 0;
    const landW = stairW;

    // Helper for perimeter rail segments (defined before landing rails so both platform and landing can reuse it)
    const hrH = Math.max(0.9, inputs.handrailHeightMeters || 1.1);
    const addRailSegment = (x1: number, z1: number, x2: number, z2: number) => {
      const len = Math.hypot(x2 - x1, z2 - z1);
      if (len < 0.08) return;
      const postCount = Math.max(2, Math.ceil(len / 1.25) + 1);
      for (let p = 0; p < postCount; p++) {
        const t = p / (postCount - 1);
        const px = x1 + (x2 - x1) * t;
        const pz = z1 + (z2 - z1) * t;
        addBar(new THREE.Vector3(px, deckTopY, pz), new THREE.Vector3(px, deckTopY + hrH, pz), 0.022, railYellowMat, true);
      }
      addBar(new THREE.Vector3(x1, deckTopY + hrH, z1), new THREE.Vector3(x2, deckTopY + hrH, z2), 0.024, railYellowMat, true);
      addBar(new THREE.Vector3(x1, deckTopY + hrH * 0.5, z1), new THREE.Vector3(x2, deckTopY + hrH * 0.5, z2), 0.018, railYellowMat, true);

      const midX = (x1 + x2) / 2;
      const midZ = (z1 + z2) / 2;
      const dx = x2 - x1;
      const dz = z2 - z1;
      const toeGeo = new THREE.BoxGeometry(len, 0.12, 0.015);
      const toe = new THREE.Mesh(toeGeo, railYellowMat);
      toe.position.set(midX, deckTopY + 0.06, midZ);
      toe.rotation.y = -Math.atan2(dz, dx);
      platformGroup.add(toe);
    };

    // Build Optional Top Landing Deck, Support Frame & Landing Guardrails
    if (hasLanding && landD > 0.1) {
      const landCenterX = gateCenterX + nDirX * (landD / 2);
      const landCenterZ = gateCenterZ + nDirZ * (landD / 2);

      // Grating deck for landing
      const landSizeX = Math.abs(uDirX) > 0.5 ? landW : landD;
      const landSizeZ = Math.abs(uDirZ) > 0.5 ? landW : landD;
      const landDeck = new THREE.Mesh(
        new THREE.BoxGeometry(landSizeX, deckThickness, landSizeZ),
        deckMat
      );
      landDeck.position.set(landCenterX, beamTopY + deckThickness / 2, landCenterZ);
      landDeck.castShadow = true;
      landDeck.receiveShadow = true;
      platformGroup.add(landDeck);

      // Subframe beams around landing
      const subH = Math.min(beamD * 0.72, 0.18);
      const subY = beamTopY - subH / 2;
      const outerX = gateCenterX + nDirX * (landD - 0.04);
      const outerZ = gateCenterZ + nDirZ * (landD - 0.04);

      [-landW / 2 + 0.04, landW / 2 - 0.04].forEach((uOff) => {
        const pIn = new THREE.Vector3(gateCenterX + uDirX * uOff, subY, gateCenterZ + uDirZ * uOff);
        const pOut = new THREE.Vector3(outerX + uDirX * uOff, subY, outerZ + uDirZ * uOff);
        addBar(pIn, pOut, subH * 0.55, darkSteelMat, false);
      });
      addBar(
        new THREE.Vector3(outerX + uDirX * (-landW / 2 + 0.04), subY, outerZ + uDirZ * (-landW / 2 + 0.04)),
        new THREE.Vector3(outerX + uDirX * (landW / 2 - 0.04), subY, outerZ + uDirZ * (landW / 2 - 0.04)),
        subH * 0.55,
        darkSteelMat,
        false
      );

      // Support legs OR cantilever knee-braces
      if (inputs.landingSupportType === 'two_support_legs') {
        [-landW / 2 + 0.05, landW / 2 - 0.05].forEach((uOff) => {
          const legX = outerX + uDirX * uOff;
          const legZ = outerZ + uDirZ * uOff;
          const legCol = new THREE.Mesh(
            new THREE.BoxGeometry(0.10, beamTopY - baseOffsetY, 0.10),
            colMat
          );
          legCol.position.set(legX, baseOffsetY + (beamTopY - baseOffsetY) / 2, legZ);
          legCol.castShadow = true;
          legCol.receiveShadow = true;
          platformGroup.add(legCol);

          if (inputs.baseSupportType === 'heavy_duty_castors') {
            const w = new THREE.Mesh(wheelGeo, darkSteelMat);
            w.position.set(legX, 0.095, legZ);
            platformGroup.add(w);
            const f = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.10, 0.11), railYellowMat);
            f.position.set(legX, 0.15, legZ);
            platformGroup.add(f);
          } else {
            const p = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.03, 0.22), darkSteelMat);
            p.position.set(legX, 0.015, legZ);
            platformGroup.add(p);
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
      } else {
        // Cantilever diagonal knee-brace brackets back to main platform edge
        const braceDrop = Math.min(Hy * 0.55, landD * 0.85);
        [-landW / 2 + 0.05, landW / 2 - 0.05].forEach((uOff) => {
          const pOuter = new THREE.Vector3(outerX + uDirX * uOff, subY, outerZ + uDirZ * uOff);
          const pInner = new THREE.Vector3(
            gateCenterX + uDirX * uOff,
            Math.max(baseOffsetY + 0.2, beamTopY - braceDrop),
            gateCenterZ + uDirZ * uOff
          );
          addBar(pInner, pOuter, 0.06, darkSteelMat, false);
        });
      }

      // Guardrails around closed sides of the top landing
      if (inputs.includeHandrails) {
        const innerU1 = gateCenterX + uDirX * (-landW / 2 + 0.03) + nDirX * 0.02;
        const innerZ1 = gateCenterZ + uDirZ * (-landW / 2 + 0.03) + nDirZ * 0.02;
        const innerU2 = gateCenterX + uDirX * (landW / 2 - 0.03) + nDirX * 0.02;
        const innerZ2 = gateCenterZ + uDirZ * (landW / 2 - 0.03) + nDirZ * 0.02;

        const outU1 = gateCenterX + uDirX * (-landW / 2 + 0.03) + nDirX * (landD - 0.03);
        const outZ1 = gateCenterZ + uDirZ * (-landW / 2 + 0.03) + nDirZ * (landD - 0.03);
        const outU2 = gateCenterX + uDirX * (landW / 2 - 0.03) + nDirX * (landD - 0.03);
        const outZ2 = gateCenterZ + uDirZ * (landW / 2 - 0.03) + nDirZ * (landD - 0.03);

        // Side -uDir closed unless stairs turn_neg
        if (flightDir !== 'turn_neg') {
          addRailSegment(innerU1, innerZ1, outU1, outZ1);
        } else if (landD > stairW + 0.12) {
          const gapEnd = landD - stairW;
          addRailSegment(
            innerU1,
            innerZ1,
            gateCenterX + uDirX * (-landW / 2 + 0.03) + nDirX * gapEnd,
            gateCenterZ + uDirZ * (-landW / 2 + 0.03) + nDirZ * gapEnd
          );
        }

        // Side +uDir closed unless stairs turn_pos
        if (flightDir !== 'turn_pos') {
          addRailSegment(innerU2, innerZ2, outU2, outZ2);
        } else if (landD > stairW + 0.12) {
          const gapEnd = landD - stairW;
          addRailSegment(
            innerU2,
            innerZ2,
            gateCenterX + uDirX * (landW / 2 - 0.03) + nDirX * gapEnd,
            gateCenterZ + uDirZ * (landW / 2 - 0.03) + nDirZ * gapEnd
          );
        }

        // Outer edge (+nDir) closed whenever stairs turn 90 degrees
        if (flightDir !== 'straight') {
          addRailSegment(outU1, outZ1, outU2, outZ2);
        }
      }
    }

    // Determine stair start point & flight direction vector (stairDir, stairPerp)
    let stairStartX = gateCenterX;
    let stairStartZ = gateCenterZ;
    let stairDirX = nDirX;
    let stairDirZ = nDirZ;
    let stairPerpX = uDirX;
    let stairPerpZ = uDirZ;

    if (hasLanding) {
      if (flightDir === 'straight') {
        stairStartX = gateCenterX + nDirX * landD;
        stairStartZ = gateCenterZ + nDirZ * landD;
        stairDirX = nDirX;
        stairDirZ = nDirZ;
        stairPerpX = uDirX;
        stairPerpZ = uDirZ;
      } else if (flightDir === 'turn_neg') {
        const attachDistN = landD - stairW / 2;
        stairStartX = gateCenterX + nDirX * attachDistN - uDirX * (landW / 2);
        stairStartZ = gateCenterZ + nDirZ * attachDistN - uDirZ * (landW / 2);
        stairDirX = -uDirX;
        stairDirZ = -uDirZ;
        stairPerpX = nDirX;
        stairPerpZ = nDirZ;
      } else {
        const attachDistN = landD - stairW / 2;
        stairStartX = gateCenterX + nDirX * attachDistN + uDirX * (landW / 2);
        stairStartZ = gateCenterZ + nDirZ * attachDistN + uDirZ * (landW / 2);
        stairDirX = uDirX;
        stairDirZ = uDirZ;
        stairPerpX = nDirX;
        stairPerpZ = nDirZ;
      }
    }

    // Twin Stair Stringers
    [-stairW / 2, stairW / 2].forEach((offset) => {
      const topPt = new THREE.Vector3(
        stairStartX + stairPerpX * offset,
        deckTopY - 0.04,
        stairStartZ + stairPerpZ * offset
      );
      const botPt = new THREE.Vector3(
        stairStartX + stairDirX * stairRun + stairPerpX * offset,
        0.04,
        stairStartZ + stairDirZ * stairRun + stairPerpZ * offset
      );
      addBar(botPt, topPt, 0.14, darkSteelMat, false);

      const footPad = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.03, 0.18), darkSteelMat);
      footPad.position.set(botPt.x, 0.015, botPt.z);
      platformGroup.add(footPad);
    });

    // Individual Stair Treads oriented perpendicular to stairDir
    const treadDepth = Math.max(0.20, (results.stairStepGoingMm / 1000) * 1.05);
    const treadGeo =
      Math.abs(stairDirZ) > 0.5
        ? new THREE.BoxGeometry(stairW - 0.04, 0.035, treadDepth)
        : new THREE.BoxGeometry(treadDepth, 0.035, stairW - 0.04);

    for (let s = 1; s <= nSteps; s++) {
      const frac = (s - 0.5) / nSteps;
      const tx = stairStartX + stairDirX * stairRun * frac;
      const tz = stairStartZ + stairDirZ * stairRun * frac;
      const ty = deckTopY * (1 - frac);
      const tread = new THREE.Mesh(treadGeo, deckMat);
      tread.position.set(tx, ty, tz);
      tread.castShadow = true;
      tread.receiveShadow = true;
      platformGroup.add(tread);
    }

    // 5. Perimeter Handrails + Stair Handrails (with gate opening aligned to stair placement)
    if (inputs.includeHandrails) {
      const halfX = Lx / 2 + colW * 0.35;
      const halfZ = Dz / 2 + colW * 0.35;

      const gateMinU = edgeOffset - stairW / 2;
      const gateMaxU = edgeOffset + stairW / 2;

      // Rear edge (-Z)
      if (inputs.stairPlacement === 'rear_side') {
        addRailSegment(-halfX, -halfZ, gateMinU, -halfZ);
        addRailSegment(gateMaxU, -halfZ, halfX, -halfZ);
      } else {
        addRailSegment(-halfX, -halfZ, halfX, -halfZ);
      }

      // Front edge (+Z)
      if (inputs.stairPlacement === 'front_side') {
        addRailSegment(-halfX, halfZ, gateMinU, halfZ);
        addRailSegment(gateMaxU, halfZ, halfX, halfZ);
      } else {
        addRailSegment(-halfX, halfZ, halfX, halfZ);
      }

      // Left edge (-X)
      if (inputs.stairPlacement === 'left_end') {
        addRailSegment(-halfX, -halfZ, -halfX, gateMinU);
        addRailSegment(-halfX, gateMaxU, -halfX, halfZ);
      } else {
        addRailSegment(-halfX, -halfZ, -halfX, halfZ);
      }

      // Right edge (+X)
      if (inputs.stairPlacement === 'right_end') {
        addRailSegment(halfX, -halfZ, halfX, gateMinU);
        addRailSegment(halfX, gateMaxU, halfX, halfZ);
      } else {
        addRailSegment(halfX, -halfZ, halfX, halfZ);
      }

      // Inclined Stair Handrails + Knee-rails
      [-stairW / 2, stairW / 2].forEach((offset) => {
        const topBase = new THREE.Vector3(stairStartX + stairPerpX * offset, deckTopY, stairStartZ + stairPerpZ * offset);
        const botBase = new THREE.Vector3(stairStartX + stairDirX * stairRun + stairPerpX * offset, 0.04, stairStartZ + stairDirZ * stairRun + stairPerpZ * offset);
        const midBase = new THREE.Vector3().lerpVectors(botBase, topBase, 0.5);

        [botBase, midBase, topBase].forEach((pt) => {
          addBar(pt, new THREE.Vector3(pt.x, pt.y + hrH, pt.z), 0.02, railYellowMat, true);
        });
        addBar(
          new THREE.Vector3(botBase.x, botBase.y + hrH, botBase.z),
          new THREE.Vector3(topBase.x, topBase.y + hrH, topBase.z),
          0.022,
          railYellowMat,
          true
        );
        addBar(
          new THREE.Vector3(botBase.x, botBase.y + hrH * 0.5, botBase.z),
          new THREE.Vector3(topBase.x, topBase.y + hrH * 0.5, topBase.z),
          0.016,
          railYellowMat,
          true
        );
      });
    }

    // 6. Remote Mass / Equipment Load Block on Platform Deck
    const rm = inputs.remoteMass;
    if (rm?.enabled && rm.massKg > 0) {
      const rmXWorld = -Lx / 2 + Math.max(0, Math.min(Lx, rm.positionXMeters));
      const rmZWorld = -Dz / 2 + Math.max(0, Math.min(Dz, rm.positionZMeters));
      const fw = Math.max(0.2, Math.min(Lx, rm.footprintXMeters || 0.7));
      const fd = Math.max(0.2, Math.min(Dz, rm.footprintZMeters || 0.7));
      const fh = THREE.MathUtils.clamp(0.32 + rm.massKg / 3500, 0.35, 0.95);

      const rmMesh = new THREE.Mesh(new THREE.BoxGeometry(fw, fh, fd), remoteMassMat);
      rmMesh.position.set(rmXWorld, deckTopY + fh / 2, rmZWorld);
      rmMesh.castShadow = true;
      rmMesh.receiveShadow = true;
      platformGroup.add(rmMesh);

      if (showVectors) {
        const downArrow = new THREE.ArrowHelper(
          new THREE.Vector3(0, -1, 0),
          new THREE.Vector3(rmXWorld, deckTopY + fh + 0.85, rmZWorld),
          0.75,
          0xf43f5e,
          0.22,
          0.13
        );
        platformGroup.add(downArrow);
      }
    }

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
      legPositions.forEach(([lx, lz]) => {
        const isFront = lz > 0;
        const isLeft = lx < -Lx * 0.25;
        const isRight = lx > Lx * 0.25;
        const rEst = isLeft
          ? isFront
            ? results.reactionFLKn
            : results.reactionRLKn
          : isRight
          ? isFront
            ? results.reactionFRKn
            : results.reactionRRKn
          : Math.max(results.reactionIntermediateMaxKn, results.maxCornerReactionKn * 0.75);
        addReaction(lx, lz, rEst);
      });
    }

    requestRender();
  }, [inputs, results, customSections, showStressColor, showVectors, wireframeMode]);

  const handlePreset = useCallback((p: CameraPreset) => {
    sceneCtrlRef.current?.setCameraPreset(p);
  }, []);

  return (
    <div className="relative w-full h-[460px] sm:h-[520px] rounded-xl overflow-hidden bg-slate-950 border border-slate-800 select-none">
      <div ref={mountRef} className="w-full h-full" />

      {/* Minimal Top-Left Spec Overlay */}
      <div className="absolute top-3 left-3 z-10 pointer-events-none bg-slate-900/90 border border-slate-700/80 rounded-lg px-3 py-2 text-xs text-slate-100">
        <div className="font-bold tracking-tight text-white">
          3D {results.legsCount}-Leg Access Platform · {inputs.platformLengthMeters.toFixed(1)}m × {inputs.platformDepthMeters.toFixed(1)}m × {inputs.platformHeightMeters.toFixed(1)}m High
        </div>
        <div className="text-[11px] font-mono text-slate-300 mt-0.5">
          {results.materialDisplayName.split('(')[0].trim()} · {results.stairNumberOfSteps} Steps ({inputs.stairAngleDeg}°)
          {inputs.includeTopLanding
            ? ` + ${results.effectiveLandingDepthMeters.toFixed(1)}m Landing${
                inputs.stairFlightDirection !== 'straight' ? ' (90° Side-by-Side)' : ''
              }`
            : ''}{' '}
          ·{' '}
          {inputs.remoteMass.enabled && inputs.remoteMass.massKg > 0
            ? `Remote Mass: ${inputs.remoteMass.massKg} kg @ (${inputs.remoteMass.positionXMeters.toFixed(1)}m, ${inputs.remoteMass.positionZMeters.toFixed(1)}m)`
            : 'No Remote Mass Active'}{' '}
          · Drag to orbit
        </div>
      </div>

      {webglError && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950 text-slate-200 p-6 text-center">
          <p className="text-sm font-semibold">{webglError}</p>
        </div>
      )}

      {/* Collapsible Bottom Control Dock */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 w-[min(860px,95%)] flex flex-col items-center">
        <button
          type="button"
          onClick={() => setDockCollapsed(!dockCollapsed)}
          className="px-3 py-1 bg-slate-900/95 hover:bg-slate-800 text-slate-200 border border-b-0 border-slate-700 rounded-t-lg text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer"
        >
          {dockCollapsed ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
          <span>{dockCollapsed ? 'Show 3D Controls (H)' : 'Hide 3D Controls (H)'}</span>
        </button>

        {!dockCollapsed && (
          <div className="w-full bg-slate-900/95 border border-slate-700 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-100 shadow-lg">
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
                <input
                  id="viewport-legs-qty"
                  type="number"
                  step="1"
                  min="4"
                  max="100"
                  value={legsDraft}
                  onChange={(e) => handleLegsDraftChange(e.target.value)}
                  onBlur={handleLegsDraftBlur}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleLegsDraftBlur();
                  }}
                  className="w-14 px-1.5 py-0.5 text-xs font-mono font-bold text-center bg-slate-950 text-white border border-slate-600 rounded focus:outline-none focus:border-indigo-400"
                />
              </div>
            )}

            <div className="flex items-center gap-1.5">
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
                onClick={() => setShowVectors(!showVectors)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                  showVectors
                    ? 'bg-indigo-950 text-indigo-300 border-indigo-700'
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
