import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";

(() => {
  "use strict";
  const sidesInput = document.getElementById("dice-sides");
  const countInput = document.getElementById("dice-count");
  const rollButton = document.getElementById("dice-roll");
  const results = document.getElementById("dice-results");
  const total = document.getElementById("dice-total");
  const note = document.getElementById("dice-note");
  const choices = [4, 6, 8, 10, 12, 20];

  function randomInt(max) {
    if (window.crypto?.getRandomValues) {
      const range = 0x100000000, limit = range - (range % max), buf = new Uint32Array(1);
      let value;
      do { crypto.getRandomValues(buf); value = buf[0]; } while (value >= limit);
      return value % max + 1;
    }
    return Math.floor(Math.random() * max) + 1;
  }

  function geometryFor(sides) {
    if (sides === 4) return new THREE.TetrahedronGeometry(1.12, 0);
    if (sides === 6) return new THREE.BoxGeometry(1.48, 1.48, 1.48);
    if (sides === 8) return new THREE.OctahedronGeometry(1.22, 0);
    if (sides === 12) return new THREE.DodecahedronGeometry(1.18, 0);
    if (sides === 20) return new THREE.IcosahedronGeometry(1.22, 0);
    return trapezohedronGeometry();
  }

  function trapezohedronGeometry() {
    const top = new THREE.Vector3(0, 0, 1.35);
    const bottom = new THREE.Vector3(0, 0, -1.35);
    const ring = [];
    for (let i = 0; i < 10; i++) {
      const angle = i * Math.PI / 5;
      const z = i % 2 === 0 ? 0.28 : -0.28;
      ring.push(new THREE.Vector3(Math.cos(angle), Math.sin(angle), z));
    }
    const positions = [];
    for (let i = 0; i < 10; i++) {
      const a = ring[i], b = ring[(i + 1) % 10];
      positions.push(top.x, top.y, top.z, a.x, a.y, a.z, bottom.x, bottom.y, bottom.z);
      positions.push(top.x, top.y, top.z, bottom.x, bottom.y, bottom.z, b.x, b.y, b.z);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.computeVertexNormals();
    return geometry;
  }

  function faceGroups(geometry) {
    const flat = geometry.toNonIndexed();
    const pos = flat.attributes.position;
    const groups = [];
    for (let i = 0; i < pos.count; i += 3) {
      const a = new THREE.Vector3().fromBufferAttribute(pos, i);
      const b = new THREE.Vector3().fromBufferAttribute(pos, i + 1);
      const c = new THREE.Vector3().fromBufferAttribute(pos, i + 2);
      const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
      const center = a.clone().add(b).add(c).multiplyScalar(1 / 3);
      let group = groups.find(item => item.normal.dot(normal) > 0.999);
      if (!group) { group = { normal, centers: [], count: 0 }; groups.push(group); }
      group.centers.push(center);
      group.count++;
    }
    flat.dispose();
    return groups.map(group => ({
      normal: group.normal,
      center: group.centers.reduce((sum, point) => sum.add(point), new THREE.Vector3()).multiplyScalar(1 / group.centers.length)
    }));
  }

  function labelTexture(value, sides) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, 128, 128);
    ctx.fillStyle = "#172033";
    ctx.font = "900 112px Arial";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(value), 64, 66);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  function makeDie(sides, value, host) {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    camera.position.set(0, 0, 5.7);
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(132, 132);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(0x000000, 0);
    host.append(renderer.domElement);
    renderer.domElement.setAttribute("aria-hidden", "true");

    scene.add(new THREE.HemisphereLight(0xffffff, 0x64748b, 2.0));
    const keyLight = new THREE.DirectionalLight(0xffffff, 2.3);
    keyLight.position.set(-3, 4, 6);
    scene.add(keyLight);
    const fill = new THREE.DirectionalLight(0x9b7cff, 1.0);
    fill.position.set(4, -2, 3);
    scene.add(fill);

    const root = new THREE.Group();
    scene.add(root);
    const geometry = geometryFor(sides);
    const body = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
      color: 0xe8edf5, roughness: 0.31, metalness: 0.08, flatShading: true
    }));
    root.add(body);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 1), new THREE.LineBasicMaterial({ color: 0x65748b, transparent: true, opacity: 0.85 }));
    root.add(edges);

    const faces = faceGroups(geometry);
    faces.forEach((face, index) => {
      const texture = labelTexture(index + 1, sides);
      const label = new THREE.Mesh(
        new THREE.PlaneGeometry(({ 4: 0.76, 6: 1.02, 8: 0.78, 10: 0.62, 12: 0.76, 20: 0.68 })[sides] || 0.76, ({ 4: 0.76, 6: 1.02, 8: 0.78, 10: 0.62, 12: 0.76, 20: 0.68 })[sides] || 0.76),
        new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 })
      );
      label.position.copy(face.center).addScaledVector(face.normal, 0.012);
      label.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), face.normal);
      root.add(label);
      face.value = index + 1;
      face.label = label;
    });

    const targetFace = faces[(value - 1) % faces.length];
    const targetQuaternion = new THREE.Quaternion().setFromUnitVectors(targetFace.normal, new THREE.Vector3(0, 0, 1));
    const initialQuaternion = new THREE.Quaternion().setFromEuler(new THREE.Euler(
      Math.random() * Math.PI * 2, Math.random() * Math.PI * 2, Math.random() * Math.PI * 2
    ));
    root.quaternion.copy(initialQuaternion);
    const start = performance.now();
    const duration = 1050;
    function animate(now) {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 4);
      const currentTarget = targetQuaternion.clone();
      const spin = new THREE.Quaternion().setFromEuler(new THREE.Euler(eased * Math.PI * 4, eased * Math.PI * 4, eased * Math.PI * 2));
      currentTarget.multiply(spin);
      root.quaternion.copy(initialQuaternion).slerp(currentTarget, eased);
      renderer.render(scene, camera);
      if (t < 1) requestAnimationFrame(animate);
      else {
        root.quaternion.copy(targetQuaternion);
        renderer.render(scene, camera);
      }
    }
    requestAnimationFrame(animate);
    host._dispose = () => {
      geometry.dispose(); body.material.dispose(); edges.geometry.dispose(); edges.material.dispose();
      root.traverse(obj => { if (obj.material?.map) obj.material.map.dispose(); if (obj.geometry && obj !== body && obj !== edges) obj.geometry.dispose(); });
      renderer.dispose();
    };
  }

  function roll() {
    const sides = choices.includes(Number(sidesInput.value)) ? Number(sidesInput.value) : 6;
    const count = Math.min(20, Math.max(1, Math.trunc(Number(countInput.value) || 1)));
    sidesInput.value = String(sides);
    countInput.value = String(count);
    const values = Array.from({ length: count }, () => randomInt(sides));
    results.querySelectorAll(".dice-result").forEach(node => node._dispose?.());
    results.replaceChildren();
    values.forEach((value, index) => {
      const die = document.createElement("div");
      die.className = "dice-result is-rolling";
      die.style.setProperty("--roll-delay", (index * 70) + "ms");
      const model = document.createElement("div");
      model.className = "dice-model";
      model.setAttribute("role", "img");
      model.setAttribute("aria-label", "D" + sides + " die showing " + value);
      die.append(model);
      const label = document.createElement("small");
      label.className = "dice-value-label";
      label.textContent = "D" + sides + " · " + value;
      die.append(label);
      results.append(die);
      makeDie(sides, value, model);
      die._dispose = () => model._dispose?.();
    });
    total.textContent = values.reduce((a, b) => a + b, 0).toLocaleString();
    note.textContent = count + " " + (count === 1 ? "die" : "dice") + " rolled · D" + sides + " (" + sides + " sides) each";
  }

  sidesInput.addEventListener("change", () => {
    if (!choices.includes(Number(sidesInput.value))) sidesInput.value = "6";
  });
  rollButton.addEventListener("click", roll);
  [sidesInput, countInput].forEach(input => input.addEventListener("keydown", event => {
    if (event.key === "Enter") roll();
  }));
  roll();
})();
