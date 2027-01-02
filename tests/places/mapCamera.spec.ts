import { describe, expect, it } from 'vitest';
import { cameraBounds, clipOutlineToMapBounds } from '@/lib/places/mapCamera';
import bbox from '@turf/bbox';
import type { FeatureCollection } from 'geojson';

describe('cameraBounds', () => {
  it('gives wide countries a minimum viewport even for tight marker clusters', () => {
    const world: FeatureCollection = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [20, 50],
                [180, 50],
                [180, 70],
                [-180, 70],
                [20, 70],
                [20, 50],
              ],
            ],
          },
        },
      ],
    };
    const markers = [
      { lng: 38.2, lat: 49.5, events: [] },
      { lng: 38.4, lat: 49.6, events: [] },
    ];
    const b = cameraBounds(world, markers, 'country');
    expect(b[1][0] - b[0][0]).toBeGreaterThanOrEqual(15);
    expect(b[1][1] - b[0][1]).toBeGreaterThanOrEqual(10);
  });

  it('clamps very wide country outlines and still includes markers', () => {
    const outline: FeatureCollection = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [19, 41],
                [180, 41],
                [180, 82],
                [-180, 82],
                [19, 82],
                [19, 41],
              ],
            ],
          },
        },
      ],
    };
    const markers = [{ lng: 37.6, lat: 55.75, events: [] }];
    const b = cameraBounds(outline, markers, 'country');
    expect(b[0][0]).toBeLessThan(37.6);
    expect(b[1][0]).toBeGreaterThan(37.6);
  });

  it('clips world-spanning outline to view box', () => {
    const world: FeatureCollection = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [20, 50],
                [180, 50],
                [180, 70],
                [-180, 70],
                [20, 70],
                [20, 50],
              ],
            ],
          },
        },
      ],
    };
    const view: [[number, number], [number, number]] = [
      [25, 48],
      [55, 62],
    ];
    const clipped = clipOutlineToMapBounds(world, view);
    const b = bbox(clipped);
    expect(b[0]).toBeGreaterThanOrEqual(24);
    expect(b[2]).toBeLessThanOrEqual(56);
  });

  it('country mode includes full outline bbox not only markers', () => {
    const ukraine: FeatureCollection = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [22, 44],
                [40, 44],
                [40, 53],
                [22, 53],
                [22, 44],
              ],
            ],
          },
        },
      ],
    };
    const markers = [{ lng: 30.5, lat: 50.45, events: [] }];
    const b = cameraBounds(ukraine, markers, 'country');
    expect(b[0][0]).toBeLessThanOrEqual(23);
    expect(b[1][0]).toBeGreaterThanOrEqual(39);
  });

  it('frames oblast outline in region mode', () => {
    const oblast: FeatureCollection = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { shapeName: 'Khmelnytskyi Oblast' },
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [26.2, 48.5],
                [27.9, 48.5],
                [27.9, 50.5],
                [26.2, 50.5],
                [26.2, 48.5],
              ],
            ],
          },
        },
      ],
    };
    const markers = [{ lng: 27.0, lat: 49.5, events: [] }];
    const b = cameraBounds(oblast, markers, 'region');
    const lngSpan = b[1][0] - b[0][0];
    expect(lngSpan).toBeLessThan(4);
    expect(lngSpan).toBeGreaterThan(1);
  });
});
