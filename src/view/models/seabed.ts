/** What the legs stand in: rock, kelp and a few drowned things. Scenery only. */
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { createStream } from "../../core/random";
import type { Kit } from "./kit";

/** Returns the clock uniform that drives the kelp. */
export function buildSeabed(kit: Kit, moving: THREE.Object3D): THREE.IUniform<number> {
  const stream = createStream(6, "seabed");
  const rock = kit.mats.surface("rock", { roughness: 0.95 });
  kit.tile([112, 5, 6], "rock", { x: 48, y: -50.5, z: -2 });
  for (let x = -4; x < 100; x += 1.6) {
    const size = 0.5 + stream.next() * 1.4;
    const geometry = new THREE.DodecahedronGeometry(size, 0);
    geometry.scale(1.2, 0.7 + stream.next() * 0.5, 1);
    kit.batch.add(geometry, rock, {
      x: x + stream.next(),
      y: -48 + stream.next() * 0.9,
      z: -3 + stream.next() * 3,
      ry: stream.next() * 3,
    });
  }
  // A drowned crate, an anchor and its chain.
  kit.tile(
    [1.6, 1.3, 1.1],
    "crate",
    { x: 40.5, y: -46.7, z: -0.8, rz: 0.35 },
    { colour: 0x5a7080 },
  );
  const iron = kit.steel(0x394a55);
  kit.rod([56, -46.8, -0.6], [56, -44.2, -0.6], 0.16, iron);
  kit.batch.add(new THREE.TorusGeometry(1.1, 0.14, 6, 18, Math.PI), iron, {
    x: 56,
    y: -45.8,
    z: -0.6,
    rz: Math.PI,
  });
  kit.batch.add(new THREE.TorusGeometry(0.28, 0.08, 6, 12), iron, { x: 56, y: -44, z: -0.6 });
  for (let i = 0; i < 16; i += 1) {
    kit.batch.add(new THREE.TorusGeometry(0.18, 0.05, 5, 10), iron, {
      x: 56.1 + i * 0.28,
      y: -44 + Math.sin(i * 0.4) * 0.4 - i * 0.18,
      z: -0.6,
      ry: i % 2 ? Math.PI / 2 : 0,
    });
  }

  // Kelp stands: one mesh, swayed by the vertex shader from a per blade phase.
  const material = kit.mats.own(
    kit.mats.surface("kelp", { alphaTest: 0.5, side: THREE.DoubleSide }).clone(),
  );
  const time = { value: 0 };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader =
      `uniform float uTime;\nattribute float sway;\n${shader.vertexShader}`.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n  transformed.x += sin(uTime * 0.8 + position.x * 1.7) * sway;",
      );
  };
  const blades: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 46; i += 1) {
    const height = 2.2 + stream.next() * 4.5;
    const blade = new THREE.PlaneGeometry(1 + stream.next() * 0.5, height, 1, 6);
    const position = blade.getAttribute("position");
    const sway = new Float32Array(position.count);
    for (let v = 0; v < position.count; v += 1) {
      sway[v] = ((position.getY(v) + height / 2) / height) ** 2 * 0.45;
    }
    blade.setAttribute("sway", new THREE.BufferAttribute(sway, 1));
    blade.translate(
      2 + stream.next() * 92,
      -48 + stream.next() * 0.6 + height / 2,
      -3.5 + stream.next() * 3.8,
    );
    blades.push(blade);
  }
  const mesh = new THREE.Mesh(mergeGeometries(blades), material);
  for (const blade of blades) blade.dispose();
  mesh.receiveShadow = true;
  moving.add(mesh);
  return time;
}
