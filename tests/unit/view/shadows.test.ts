import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { castsVisibleShadow } from "../../../src/view/geo";

describe("shadow casters", () => {
  it("skips anything too small for its shadow to show", () => {
    expect(castsVisibleShadow(new THREE.BoxGeometry(0.12, 0.12, 0.06))).toBe(false);
    expect(castsVisibleShadow(new THREE.BoxGeometry(0.22, 0.55, 0.22))).toBe(true);
    expect(castsVisibleShadow(new THREE.CylinderGeometry(0.4, 0.4, 0.1))).toBe(true);
  });
});
