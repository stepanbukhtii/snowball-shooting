import * as THREE from "three";

// Модели гранат: одинаковые в руке (ViewModel) и в полёте (Effects).
// Центр каждой модели — примерно в начале координат, чтобы она красиво кувыркалась в полёте.

const std = (color: string, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.5, ...extra });

const lathe = (points: [number, number][], segments = 16) =>
  new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), segments);

/** Кальян: стеклянная колба с водой, металлическая шахта, блюдце, чаша с углями и шланг. */
export function buildKalyan(): THREE.Group {
  const g = new THREE.Group();
  const glass = std("#6f4fb3", { roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.55, side: THREE.DoubleSide });
  const water = std("#9fd3ff", { roughness: 0.1, transparent: true, opacity: 0.6 });
  const metal = std("#c9c9d2", { metalness: 0.9, roughness: 0.25 });
  const gold = std("#d4a83a", { metalness: 0.9, roughness: 0.3 });
  const clay = std("#8b4a2b", { roughness: 0.8 });
  const hoseMat = std("#2a2a2a", { roughness: 0.7 });

  // Колба-ваза
  const flask = new THREE.Mesh(
    lathe([[0, -0.2], [0.09, -0.2], [0.125, -0.17], [0.135, -0.12], [0.12, -0.07], [0.07, -0.03], [0.035, -0.01], [0.03, 0.01]], 20),
    glass,
  );
  const waterMesh = new THREE.Mesh(lathe([[0, -0.195], [0.085, -0.195], [0.118, -0.17], [0.127, -0.13], [0, -0.13]], 20), water);
  // Шахта с кольцами
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, 0.28, 10), metal);
  shaft.position.y = 0.1;
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.16, 6), metal);
  tube.position.y = -0.09; // трубка, уходящая в воду
  const rings = [0.0, 0.06, 0.15].map((y) => {
    const r = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.008, 6, 14), gold);
    r.rotation.x = Math.PI / 2;
    r.position.y = y;
    return r;
  });
  // Блюдце для углей
  const tray = new THREE.Mesh(lathe([[0, 0.2], [0.08, 0.2], [0.085, 0.212], [0, 0.205]], 20), metal);
  // Глиняная чаша, фольга и угли
  const bowl = new THREE.Mesh(lathe([[0.012, 0.22], [0.022, 0.22], [0.05, 0.27], [0.052, 0.28], [0, 0.28]], 14), clay);
  const foil = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.004, 14), metal);
  foil.position.y = 0.283;
  const coalMat = std("#ff6a1a", { emissive: "#ff3d00", emissiveIntensity: 1.2, roughness: 0.9 });
  const coals = [-0.02, 0.02].map((x, i) => {
    const c = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.018, 0.025), coalMat);
    c.position.set(x, 0.294, i ? 0.012 : -0.012);
    c.rotation.y = 0.4 + i;
    return c;
  });
  // Боковой порт и шланг с мундштуком
  const port = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.05, 6), metal);
  port.rotation.z = Math.PI / 2;
  port.position.set(0.035, 0.1, 0);
  const hoseCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.055, 0.1, 0),
    new THREE.Vector3(0.12, 0.13, 0.02),
    new THREE.Vector3(0.18, 0.05, 0.05),
    new THREE.Vector3(0.17, -0.1, 0.07),
    new THREE.Vector3(0.12, -0.17, 0.09),
  ]);
  const hose = new THREE.Mesh(new THREE.TubeGeometry(hoseCurve, 24, 0.011, 6), hoseMat);
  const mouthpiece = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.014, 0.06, 8), gold);
  mouthpiece.position.set(0.1, -0.2, 0.1);
  mouthpiece.rotation.z = -0.7;

  g.add(flask, waterMesh, tube, shaft, ...rings, tray, bowl, foil, ...coals, port, hose, mouthpiece);
  return g;
}

let beerLabel: THREE.Texture | null = null;
function beerLabelTexture(): THREE.Texture {
  if (beerLabel) return beerLabel;
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#f0d36a";
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = "#b8201a";
  ctx.fillRect(0, 6, 256, 6);
  ctx.fillRect(0, 52, 256, 6);
  ctx.fillStyle = "#3a1c06";
  ctx.font = "bold 30px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("ПИВКО", 64, 33);
  ctx.fillText("ПИВКО", 192, 33);
  beerLabel = new THREE.CanvasTexture(c);
  beerLabel.colorSpace = THREE.SRGBColorSpace;
  return beerLabel;
}

/** Бутылка пива: коричневое стекло, этикетка, кольцо на горлышке и пробка. */
export function buildPivko(): THREE.Group {
  const g = new THREE.Group();
  const glass = std("#6b3a0a", { roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.92 });
  const bottle = new THREE.Mesh(
    lathe([
      [0, -0.15], [0.05, -0.15], [0.057, -0.143], [0.058, 0.03], [0.054, 0.06], [0.04, 0.09],
      [0.024, 0.115], [0.019, 0.135], [0.019, 0.17], [0.023, 0.175], [0.023, 0.185], [0, 0.185],
    ], 20),
    glass,
  );
  const label = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0595, 0.0595, 0.09, 24, 1, true),
    std("#ffffff", { map: beerLabelTexture(), roughness: 0.6 }),
  );
  label.position.y = -0.04;
  const neckLabel = new THREE.Mesh(new THREE.CylinderGeometry(0.0205, 0.0205, 0.02, 14, 1, true), std("#b8201a", { roughness: 0.6 }));
  neckLabel.position.y = 0.15;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.025, 0.014, 14), std("#d4a83a", { metalness: 0.8, roughness: 0.3 }));
  cap.position.y = 0.19;
  g.add(bottle, label, neckLabel, cap);
  g.position.y = -0.02;
  const wrap = new THREE.Group();
  wrap.add(g);
  return wrap;
}

/** Кочан квашеной капусты: плотная сердцевина и несколько слоёв листьев. */
export function buildCabbage(): THREE.Group {
  const g = new THREE.Group();
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 12), std("#d4ec9f", { roughness: 0.6 }));
  core.scale.y = 0.92;
  g.add(core);
  const shades = ["#a8d86a", "#8fcf5e", "#7dbb4c", "#6aa83e"];
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // Слои листьев: внутренние светлее и плотнее, внешние темнее и отогнуты наружу
  for (let layer = 0; layer < 3; layer++) {
    const count = 5 + layer;
    const radius = 0.13 + layer * 0.018;
    for (let i = 0; i < count; i++) {
      const geo = new THREE.SphereGeometry(radius, 12, 10, 0, 1.7 + rand() * 0.4, 0.25 + layer * 0.15, 2.1 - layer * 0.1);
      const leaf = new THREE.Mesh(geo, std(shades[layer + (i % 2)], { roughness: 0.6, side: THREE.DoubleSide }));
      const pivot = new THREE.Group();
      pivot.rotation.y = (i / count) * Math.PI * 2 + layer * 0.6 + rand() * 0.3;
      leaf.rotation.x = -0.08 - layer * 0.1 - rand() * 0.08; // отгиб листа наружу
      leaf.scale.set(1, 0.95 + rand() * 0.1, 1);
      pivot.add(leaf);
      g.add(pivot);
    }
  }
  // Кочерыжка снизу
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.05, 8), std("#e8f2c8", { roughness: 0.8 }));
  stem.position.y = -0.14;
  g.add(stem);
  return g;
}

/**
 * Петух целиком (белое тело, гребешок, бородка, клюв, глаза, крылья, хвост, лапы).
 * Начало координат — у ног, клюв смотрит в -Z. Лапы названы legL/legR для анимации.
 */
export function buildRoosterBody(): THREE.Group {
  const body = new THREE.Group();
  const white = std("#f5f0e6", { roughness: 0.8 });
  const red = std("#d8261c");
  const orange = std("#f39c12");
  const black = std("#111111");
  const tailMat = std("#2b5e3b");
  const tailMat2 = std("#1d3f6b");
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.25, 14, 10), white);
  torso.scale.set(1, 0.9, 1.3);
  torso.position.y = 0.38;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), white);
  head.position.set(0, 0.62, -0.22);
  const comb = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.12, 0.16), red);
  comb.position.set(0, 0.78, -0.22);
  const wattle = new THREE.Mesh(new THREE.SphereGeometry(0.04), red);
  wattle.position.set(0, 0.52, -0.32);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.12, 6), orange);
  beak.rotation.x = -Math.PI / 2;
  beak.position.set(0, 0.6, -0.38);
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.02), black);
  eye.position.set(0.09, 0.66, -0.3);
  const eye2 = eye.clone();
  eye2.position.x = -0.09;
  const wingGeo = new THREE.SphereGeometry(0.16, 10, 8);
  const wingL = new THREE.Mesh(wingGeo, white);
  wingL.scale.set(0.3, 0.7, 1.1);
  wingL.position.set(-0.23, 0.4, 0.02);
  wingL.rotation.x = 0.2;
  const wingR = wingL.clone();
  wingR.position.x = 0.23;
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.4, 8), tailMat);
  tail.rotation.x = -0.9;
  tail.position.set(0, 0.55, 0.3);
  const tail2 = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.34, 8), tailMat2);
  tail2.rotation.x = -1.3;
  tail2.position.set(0, 0.5, 0.36);
  const legGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.2);
  const legL = new THREE.Mesh(legGeo, orange);
  legL.position.set(-0.08, 0.1, 0);
  legL.name = "legL";
  const legR = legL.clone();
  legR.position.x = 0.08;
  legR.name = "legR";
  body.add(torso, head, comb, wattle, beak, eye, eye2, wingL, wingR, tail, tail2, legL, legR);
  return body;
}

/** Петух-граната: тот же петух, уменьшенный и отцентрированный. */
export function buildRoosterGrenade(): THREE.Group {
  const g = new THREE.Group();
  const body = buildRoosterBody();
  const s = 0.45;
  body.scale.setScalar(s);
  body.position.y = -0.42 * s;
  g.add(body);
  return g;
}
