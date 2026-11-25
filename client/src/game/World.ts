import * as THREE from "three";
import { MAP } from "@arena/shared";

/** Статичный мир: свет, небо, карта из map.json, падающий снег. */
export class World {
  readonly scene = new THREE.Scene();
  private snow: THREE.Points;
  private snowSpeeds: Float32Array;

  constructor() {
    const scene = this.scene;
    scene.background = new THREE.Color("#b9cfe3");
    scene.fog = new THREE.Fog("#b9cfe3", 30, 110);

    const hemi = new THREE.HemisphereLight("#e6f2ff", "#8a9bb0", 1.3);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight("#fff6e8", 2.2);
    sun.position.set(18, 40, 12);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -45;
    sc.right = 45;
    sc.top = 45;
    sc.bottom = -45;
    sc.near = 1;
    sc.far = 120;
    sun.shadow.bias = -0.0005;
    scene.add(sun);

    const materials = new Map<string, THREE.MeshStandardMaterial>();
    for (const b of MAP.boxes) {
      let mat = materials.get(b.color);
      if (!mat) {
        const isCrate = b.color.toLowerCase() === "#8b6a43";
        mat = new THREE.MeshStandardMaterial({ color: isCrate ? "#ffffff" : b.color, roughness: 0.9 });
        if (isCrate) mat.map = crateTexture();
        materials.set(b.color, mat);
      }
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(b.size[0], b.size[1], b.size[2]), mat);
      mesh.position.set(b.pos[0], b.pos[1], b.pos[2]);
      mesh.castShadow = b.size[1] < 4.5; // внешние стены не отбрасывают тень на всю карту
      mesh.receiveShadow = true;
      scene.add(mesh);
    }

    // Холмы снега вокруг арены, чтобы мир не обрывался
    const hillMat = new THREE.MeshStandardMaterial({ color: "#eef4fa", roughness: 1 });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), hillMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.02;
    scene.add(ground);
    const rnd = mulberry(7);
    for (let i = 0; i < 40; i++) {
      const a = rnd() * Math.PI * 2;
      const d = 55 + rnd() * 60;
      const r = 6 + rnd() * 14;
      const hill = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 10), hillMat);
      hill.position.set(Math.cos(a) * d, -r * 0.55, Math.sin(a) * d);
      scene.add(hill);
    }
    // Ёлки за стенами
    const trunkMat = new THREE.MeshStandardMaterial({ color: "#5b3d23" });
    const pineMat = new THREE.MeshStandardMaterial({ color: "#2f5d46", roughness: 1 });
    for (let i = 0; i < 50; i++) {
      const a = rnd() * Math.PI * 2;
      const d = 45 + rnd() * 40;
      const s = 0.8 + rnd() * 0.8;
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 1.5), trunkMat);
      trunk.position.y = 0.75;
      tree.add(trunk);
      for (let k = 0; k < 3; k++) {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(2.2 - k * 0.6, 2.4, 8), pineMat);
        cone.position.y = 2 + k * 1.3;
        tree.add(cone);
      }
      tree.scale.setScalar(s * 1.6);
      tree.position.set(Math.cos(a) * d, 0, Math.sin(a) * d * 1.2);
      scene.add(tree);
    }

    // Падающий снег
    const count = 3000;
    const pos = new Float32Array(count * 3);
    this.snowSpeeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (rnd() - 0.5) * 80;
      pos[i * 3 + 1] = rnd() * 30;
      pos[i * 3 + 2] = (rnd() - 0.5) * 100;
      this.snowSpeeds[i] = 0.8 + rnd() * 1.2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.snow = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ color: "#ffffff", size: 0.12, transparent: true, opacity: 0.85, depthWrite: false }),
    );
    scene.add(this.snow);
  }

  update(dt: number, time: number): void {
    const attr = this.snow.geometry.getAttribute("position") as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    for (let i = 0; i < this.snowSpeeds.length; i++) {
      arr[i * 3 + 1] -= this.snowSpeeds[i] * dt;
      arr[i * 3] += Math.sin(time * 0.7 + i) * 0.2 * dt;
      if (arr[i * 3 + 1] < 0) arr[i * 3 + 1] += 30;
    }
    attr.needsUpdate = true;
  }
}

function crateTexture(): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#a07a4c";
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = "#6e5232";
  g.lineWidth = 10;
  g.strokeRect(5, 5, 118, 118);
  g.lineWidth = 8;
  g.beginPath();
  g.moveTo(8, 8);
  g.lineTo(120, 120);
  g.stroke();
  for (let y = 20; y < 128; y += 22) {
    g.fillStyle = "rgba(0,0,0,0.08)";
    g.fillRect(0, y, 128, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function mulberry(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
