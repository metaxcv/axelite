/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type VrReferenceSpace = 'bounded-floor' | 'local-floor' | 'local' | 'viewer';
export type VrLocomotionComfort = 'snap-turn' | 'teleport' | 'smooth';

export interface VrDeviceConfig {
  readonly preferredReferenceSpaces: readonly VrReferenceSpace[];
  readonly defaultComfortMode: VrLocomotionComfort;
  readonly snapTurnDegrees: number;
  readonly defaultIpdMm: number;
  readonly comfortVignetteEnabled: boolean;
}

export const defaultVrConfig: VrDeviceConfig = {
  preferredReferenceSpaces: ['bounded-floor', 'local-floor', 'local', 'viewer'],
  defaultComfortMode: 'snap-turn',
  snapTurnDegrees: 30,
  defaultIpdMm: 63,
  comfortVignetteEnabled: true,
};
