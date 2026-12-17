import React, { useEffect, useRef, useState } from 'react';
import type { PowerAppRuntime } from '../engine/runtime';
import { TRANSLATIONS, type Lang } from '../i18n';
import { ControlRenderer } from './ControlRenderer';
import { evalColor, evalNum } from './styleUtils';

export type DeviceMode = 'phone' | 'tablet' | 'desktop';
export type DeviceOrientation = 'portrait' | 'landscape';

interface CanvasStageProps {
  runtime: PowerAppRuntime;
  deviceMode: DeviceMode;
  orientation: DeviceOrientation;
  scaleMode: 'fit' | 'actual';
  showDeviceFrame: boolean;
  lang?: Lang;
}

export function getDeviceViewportSize(
  deviceMode: DeviceMode,
  orientation: DeviceOrientation,
  appWidth: number,
  appHeight: number,
  appType: string
): { width: number; height: number } {
  if (deviceMode === 'phone') {
    const baseW = appType === 'Phone' ? Math.min(appWidth, appHeight) : 430;
    const baseH = appType === 'Phone' ? Math.max(appWidth, appHeight) : 932;
    return orientation === 'portrait' ? { width: baseW, height: baseH } : { width: baseH, height: baseW };
  }
  if (deviceMode === 'tablet') {
    const baseW = appType === 'Tablet' ? Math.max(appWidth, appHeight) : 1024;
    const baseH = appType === 'Tablet' ? Math.min(appWidth, appHeight) : 768;
    return orientation === 'landscape' ? { width: baseW, height: baseH } : { width: baseH, height: baseW };
  }
  // Desktop widescreen
  return { width: Math.max(1366, appType === 'Custom' ? appWidth : 1366), height: Math.max(768, appType === 'Custom' ? appHeight : 768) };
}

export const CanvasStage: React.FC<CanvasStageProps> = ({
  runtime,
  deviceMode,
  orientation,
  scaleMode,
  showDeviceFrame,
  lang = 'de',
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [stageScale, setStageScale] = useState(1);

  const meta = runtime.app.metadata;
  const activeScreen = runtime.getActiveScreen();

  const deviceVp = getDeviceViewportSize(deviceMode, orientation, meta.width, meta.height, meta.appType);

  // For responsive apps (scaleToFit === false), push live device dimensions into runtime
  useEffect(() => {
    if (!meta.scaleToFit) {
      runtime.setViewportSize(deviceVp.width, deviceVp.height);
    }
  }, [runtime, meta.scaleToFit, deviceVp.width, deviceVp.height]);

  useEffect(() => {
    const compute = () => {
      if (scaleMode === 'actual') {
        setStageScale(1);
        return;
      }
      const el = containerRef.current;
      if (!el) return;
      const chromeX = showDeviceFrame ? (deviceMode === 'tablet' ? 68 : deviceMode === 'desktop' ? 48 : 56) : 32;
      const chromeY = showDeviceFrame ? (deviceMode === 'desktop' ? 92 : 76) : 32;
      const availW = Math.max(220, el.clientWidth - chromeX);
      const availH = Math.max(220, el.clientHeight - chromeY);
      const next = Math.min(availW / deviceVp.width, availH / deviceVp.height, 1.1);
      setStageScale(Math.max(0.18, next));
    };

    compute();
    const ro = new ResizeObserver(compute);
    if (containerRef.current) ro.observe(containerRef.current);
    return () => ro.disconnect();
  }, [deviceVp.width, deviceVp.height, scaleMode, showDeviceFrame, deviceMode]);

  if (!activeScreen) {
    return <div className="stage-empty">{TRANSLATIONS[lang].noScreensFound}</div>;
  }

  const screenFill = evalColor(runtime, activeScreen, 'Fill', { selfControl: activeScreen }, '#ffffff');
  const sortedChildren = activeScreen.children
    .slice()
    .sort(
      (a, b) =>
        evalNum(runtime, a, 'ZIndex', { parentControl: activeScreen }, 1) -
        evalNum(runtime, b, 'ZIndex', { parentControl: activeScreen }, 1)
    );

  // Outer scaled device screen size in CSS pixels
  const vpCssW = Math.round(deviceVp.width * stageScale);
  const vpCssH = Math.round(deviceVp.height * stageScale);

  // Internal PowerApps canvas dimensions & inner scale inside the device screen
  const appCanvasW = meta.scaleToFit ? meta.width : deviceVp.width;
  const appCanvasH = meta.scaleToFit ? meta.height : deviceVp.height;
  const innerFit = meta.scaleToFit
    ? Math.min(deviceVp.width / appCanvasW, deviceVp.height / appCanvasH)
    : 1;
  const totalCanvasScale = innerFit * stageScale;
  const renderedCanvasW = Math.round(appCanvasW * totalCanvasScale);
  const renderedCanvasH = Math.round(appCanvasH * totalCanvasScale);

  const frameClass = showDeviceFrame ? `with-frame frame-${deviceMode} frame-${orientation}` : '';

  return (
    <div ref={containerRef} className="canvas-stage">
      <div className={`device-shell ${frameClass}`}>
        {showDeviceFrame && deviceMode === 'phone' && <div className="device-notch" />}
        {showDeviceFrame && deviceMode === 'tablet' && <div className="tablet-camera" />}
        {showDeviceFrame && deviceMode === 'desktop' && (
          <div className="desktop-topbar" style={{ width: vpCssW }}>
            <div className="desktop-dots">
              <span className="dot red" />
              <span className="dot yellow" />
              <span className="dot green" />
            </div>
            <div className="desktop-address">
              apps.powerapps.com/play/{encodeURIComponent(meta.name)}
            </div>
            <div className="desktop-dims-tag">
              {deviceVp.width}×{deviceVp.height}
            </div>
          </div>
        )}

        <div
          className={`canvas-viewport viewport-${deviceMode}`}
          style={{
            width: vpCssW,
            height: vpCssH,
            backgroundColor: meta.backgroundColor || '#1e293b',
          }}
        >
          <div
            className="canvas-letterbox-slot"
            style={{
              width: renderedCanvasW,
              height: renderedCanvasH,
            }}
          >
            <div
              className="powerapp-screen"
              style={{
                width: appCanvasW,
                height: appCanvasH,
                backgroundColor: screenFill,
                transform: `scale(${totalCanvasScale})`,
                transformOrigin: 'top left',
              }}
            >
              {/* PowerApps Notify() toast banners */}
              {runtime.notifications.length > 0 && (
                <div className="pa-notifications">
                  {runtime.notifications.map((n) => (
                    <div key={n.id} className={`pa-notif pa-notif-${n.type}`}>
                      <span>{n.message}</span>
                      <button
                        type="button"
                        className="pa-notif-close"
                        onClick={() => runtime.dismissNotification(n.id)}
                        aria-label="Close"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {sortedChildren.map((child) => (
                <ControlRenderer
                  key={child.id}
                  runtime={runtime}
                  control={child}
                  scope={{ parentControl: activeScreen }}
                />
              ))}
            </div>
          </div>
        </div>

        {showDeviceFrame && deviceMode === 'phone' && <div className="phone-home-bar" />}
      </div>
    </div>
  );
};
