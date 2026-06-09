/**
 * =============================================================================
 * MapComponent.tsx — 家长端高德地图（答辩：Web JS API，非 Android SDK）
 * =============================================================================
 *
 * 【功能模块】
 *   1. mount：AMapLoader 加载 Key + securityJsCode，初始化 Map
 *   2. Geolocation：家长当前位置 → 导航起点 currentPosition
 *   3. childLocation prop 变化 → 儿童 Marker + 居中
 *   4. startNavigation：AMap.Driving / AMap.Walking 画路线
 *
 * 【Props】
 *   childLocation — 儿童最新经纬度（GCJ-02）
 *   onNavigate    — 路线规划成功回调（可选）
 * =============================================================================
 */

import React, { useEffect, useRef, useState, useCallback } from 'react';
import AMapLoader from '@amap/amap-jsapi-loader';
import { App, Button, Select, Spin } from 'antd';
import { AimOutlined, CarOutlined, EnvironmentOutlined } from '@ant-design/icons';
import type { NavigationMode } from '../types';
import { useTranslation } from 'react-i18next';
import { useIsMobile } from '../hooks/useIsMobile';

interface MapComponentProps {
  childLocation?: { latitude: number; longitude: number; address?: string } | null;
  locationTrail?: Array<{ latitude: number; longitude: number }>;
  onNavigate?: (mode: NavigationMode) => void;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
const AMAP_KEY = import.meta.env.VITE_AMAP_KEY || 'YOUR_AMAP_KEY';
const AMAP_SECRET = import.meta.env.VITE_AMAP_SECRET || '';
const safeResizeMap = (map: { resize?: () => void } | null) => {
  if (map && typeof map.resize === 'function') {
    map.resize();
  }
};

const MapComponent: React.FC<MapComponentProps> = ({ childLocation, locationTrail, onNavigate }) => {
  const { message } = App.useApp();
  const isMobile = useIsMobile();
  const { t, i18n } = useTranslation();
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstance = useRef<any>(null);
  const drivingRef = useRef<any>(null);
  const walkingRef = useRef<any>(null);
  const childMarkerRef = useRef<any>(null);
  const trailPolylineRef = useRef<any>(null);
  const childLocationRef = useRef(childLocation);
  const [loading, setLoading] = useState(true);
  const [mapReady, setMapReady] = useState(false);
  const [navMode, setNavMode] = useState<NavigationMode>('driving');
  const [navigating, setNavigating] = useState(false);
  const [currentPosition, setCurrentPosition] = useState<[number, number] | null>(null);

  childLocationRef.current = childLocation;

  const updateChildMarker = useCallback(
    (location: NonNullable<MapComponentProps['childLocation']>) => {
      const map = mapInstance.current;
      const AMap = (window as any).AMap;
      if (!map || !AMap) return false;

      if (childMarkerRef.current) {
        map.remove(childMarkerRef.current);
      }

      const position = new AMap.LngLat(location.longitude, location.latitude);
      const childLocLabel = t('map.childLocation');
      const marker = new AMap.Marker({
        position,
        title: childLocLabel,
        content: `<div style="
        background: #ff4d4f;
        color: white;
        padding: 6px 12px;
        border-radius: 20px;
        font-size: 12px;
        white-space: nowrap;
        box-shadow: 0 2px 8px rgba(0,0,0,0.2);
      ">📍 ${childLocLabel}</div>`,
        offset: new AMap.Pixel(-40, -20),
      });

      marker.on('click', () => {
        const infoWindow = new AMap.InfoWindow({
          content: `
          <div style="padding: 8px;">
            <h4 style="margin: 0 0 4px 0;">${t('map.currentLocation')}</h4>
            <p style="margin: 0; color: #666; font-size: 12px;">
              ${location.address || `${location.latitude}, ${location.longitude}`}
            </p>
          </div>
        `,
          offset: new AMap.Pixel(0, -30),
        });
        infoWindow.open(map, position);
      });

      map.add(marker);
      childMarkerRef.current = marker;
      map.setCenter(position);
      map.setZoom(16);
      return true;
    },
    [t]
  );

  // 初始化地图
  useEffect(() => {
    (window as any)._AMapSecurityConfig = { securityJsCode: AMAP_SECRET };
    AMapLoader.load({
      key: AMAP_KEY,
      version: '2.0',
      plugins: [
        'AMap.Geolocation',
        'AMap.Driving',
        'AMap.Walking',
        'AMap.Marker',
        'AMap.InfoWindow',
        'AMap.Scale',
        'AMap.ToolBar',
        'AMap.Polyline',
      ],
    })
      .then((AMap: any) => {
        if (!mapRef.current) return;

        const map = new AMap.Map(mapRef.current, {
          zoom: 14,
          viewMode: '2D',
        });
        mapInstance.current = map;

        map.addControl(new AMap.Scale());
        map.addControl(new AMap.ToolBar({ position: 'RB' }));

        // 获取当前位置AMap.Geolocation
        const geolocation = new AMap.Geolocation({
          enableHighAccuracy: true,
          timeout: 10000,
          zoomToAccuracy: true,
          showButton: true,
          buttonPosition: 'RB',
        });
        map.addControl(geolocation);

        geolocation.getCurrentPosition((status: string, result: any) => {
          if (status === 'complete') {
            const { lng, lat } = result.position;
            setCurrentPosition([lng, lat]);
          }
        });

        setMapReady(true);
        setLoading(false);

        const latestLocation = childLocationRef.current;
        if (latestLocation) {
          updateChildMarker(latestLocation);
        }

        requestAnimationFrame(() => safeResizeMap(map));
      })
      .catch((e: Error) => {
        console.error('地图加载失败:', e);
        setLoading(false);
      });

    return () => {
      setMapReady(false);
      mapInstance.current?.destroy();
      mapInstance.current = null;
      childMarkerRef.current = null;
      trailPolylineRef.current = null;
    };
  }, [updateChildMarker]);

  // 位置轨迹折线
  useEffect(() => {
    if (!mapReady || !mapInstance.current) return;
    const AMap = (window as any).AMap;
    if (!AMap) return;

    if (trailPolylineRef.current) {
      mapInstance.current.remove(trailPolylineRef.current);
      trailPolylineRef.current = null;
    }

    const points = locationTrail?.filter((p) => p.latitude && p.longitude) ?? [];
    if (points.length < 2) return;

    const path = points.map((p) => new AMap.LngLat(p.longitude, p.latitude));
    const polyline = new AMap.Polyline({
      path,
      strokeColor: '#1890ff',
      strokeWeight: 4,
      strokeOpacity: 0.75,
      lineJoin: 'round',
    });
    mapInstance.current.add(polyline);
    trailPolylineRef.current = polyline;
    mapInstance.current.setFitView([polyline, childMarkerRef.current].filter(Boolean), false, [40, 40, 40, 40]);
  }, [locationTrail, mapReady]);

  // 儿童位置变化后更新标记（需等地图初始化完成）
  useEffect(() => {
    if (!mapReady || !childLocation) return;
    updateChildMarker(childLocation);
  }, [childLocation, mapReady, updateChildMarker, i18n.language]);

  // Tab 切回地图时容器尺寸变化，需要 resize
  useEffect(() => {
    if (!mapReady || !mapInstance.current) return;
    const timer = window.setTimeout(() => {
      safeResizeMap(mapInstance.current);
      const latestLocation = childLocationRef.current;
      if (latestLocation) {
        updateChildMarker(latestLocation);
      }
    }, 80);
    return () => window.clearTimeout(timer);
  }, [mapReady, updateChildMarker]);

  // 导航功能
  const startNavigation = useCallback(() => {
    if (!childLocation || !currentPosition) {
      message.warning(t('map.noLocation'));
      return;
    }

    const AMap = (window as any).AMap;
    if (!AMap || !mapInstance.current) return;

    setNavigating(true);

    // 清除之前的导航路线
    drivingRef.current?.clear();
    walkingRef.current?.clear();

    const origin = new AMap.LngLat(currentPosition[0], currentPosition[1]);
    const destination = new AMap.LngLat(childLocation.longitude, childLocation.latitude);

    if (navMode === 'driving') {
      const driving = new AMap.Driving({
        map: mapInstance.current,
        panel: undefined,
      });
      drivingRef.current = driving;
      driving.search(origin, destination, (status: string, result: any) => {
        setNavigating(false);
        if (status === 'complete') {
          message.success(t('map.driveOk'));
          onNavigate?.('driving');
        } else {
          message.error(t('map.driveFail', { msg: String(result) }));
        }
      });
    } else {
      const walking = new AMap.Walking({
        map: mapInstance.current,
      });
      walkingRef.current = walking;
      walking.search(origin, destination, (status: string, result: any) => {
        setNavigating(false);
        if (status === 'complete') {
          message.success(t('map.walkOk'));
          onNavigate?.('walking');
        } else {
          message.error(t('map.walkFail', { msg: String(result) }));
        }
      });
    }
  }, [childLocation, currentPosition, navMode, onNavigate, t, message]);

  const clearNavigation = useCallback(() => {
    drivingRef.current?.clear();
    walkingRef.current?.clear();
    setNavigating(false);
  }, []);

  return (
    <div className="map-component-root">
      {loading && (
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            background: '#f0f2f5',
            zIndex: 10,
          }}
        >
          <Spin size="large" description={t('map.loading')} />
        </div>
      )}
      <div ref={mapRef} style={{ width: '100%', height: '100%' }} />

      {/* 导航控制面板 */}
      {childLocation && (
        <div
          className="map-nav-panel"
          style={{
            position: 'absolute',
            bottom: 20,
            left: '50%',
            transform: 'translateX(-50%)',
            background: 'var(--color-card)',
            padding: isMobile ? '8px 10px' : '12px 20px',
            borderRadius: 12,
            boxShadow: '0 4px 20px rgba(0,0,0,0.12)',
            zIndex: 100,
          }}
        >
          <div className="map-nav-panel-row">
            <Select
              className="map-nav-mode"
              value={navMode}
              onChange={setNavMode}
              size={isMobile ? 'small' : 'middle'}
              popupMatchSelectWidth={false}
              style={{ width: '100%' }}
              options={[
                {
                  value: 'driving',
                  label: isMobile ? (
                    t('map.drive')
                  ) : (
                    <span>
                      <CarOutlined /> {t('map.drive')}
                    </span>
                  ),
                },
                {
                  value: 'walking',
                  label: isMobile ? (
                    t('map.walk')
                  ) : (
                    <span>
                      <EnvironmentOutlined /> {t('map.walk')}
                    </span>
                  ),
                },
              ]}
            />
            <Button
              className="map-nav-go-btn"
              type="primary"
              icon={<AimOutlined />}
              size={isMobile ? 'small' : 'middle'}
              block
              onClick={startNavigation}
              loading={navigating}
            >
              {isMobile ? t('map.navigateShort') : t('map.navigateTo')}
            </Button>
            <Button
              className="map-nav-clear-btn"
              size={isMobile ? 'small' : 'middle'}
              block
              onClick={clearNavigation}
            >
              {isMobile ? t('map.clearShort') : t('map.clearRoute')}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};

export default MapComponent;
