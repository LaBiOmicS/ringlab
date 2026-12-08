
import { useState, useEffect, useCallback } from 'react';
import { Activity, Heart, TrendingUp, Zap, Settings, Target, Paintbrush, MousePointer, FlaskConical } from 'lucide-react';
import { DataDashboardProps, RingData } from '../lib/types';
import { DashboardHeader } from './DashboardHeader';
import { HeartRateCard } from './HeartRateCard';
import { StepsCard } from './StepsCard';
import { BatteryCard } from './BatteryCard';
import { ConnectionStatusCard } from './ConnectionStatusCard';
import { DataQualityCard } from './DataQualityCard';
import { ActivityCard } from './ActivityCard';
import { DailyStepsCard } from './DailyStepsCard';
import { LiveStepsCard } from './LiveStepsCard';
import { AccelerometerCard } from './AccelerometerCard';
import { GestureTrainer } from './GestureTrainer';
import { DrawingCanvas } from './DrawingCanvas';
import { PointerControl } from './PointerControl';
import { SpO2Card } from './SpO2Card';
import { StatusFooter } from './StatusFooter';
import { DebugInfo } from './DebugInfo';
import { RingInfoCard } from './RingInfoCard';
import { RawSignalLab } from './RawSignalLab';
import type { RingConnectionState, RingInfo } from '../lib/colmi-ring-service';
import { Tabs } from './Tabs';

type TabId = 'overview' | 'health' | 'activity' | 'sensors' | 'raw' | 'gestures' | 'drawing' | 'pointer' | 'settings';

/**
 * DataDashboard Component
 *
 * Displays real-time health metrics from the connected Colmi ring
 * in a responsive grid layout with automatic data polling.
 */
export function DataDashboard({ ringService, onDisconnected }: DataDashboardProps) {
  const [ringData, setRingData] = useState<RingData>({
    heartRate: null,
    steps: null,
    battery: null,
    spO2: null,
    accelerometer: null,
    timestamp: Date.now()
  });
  const [isConnected, setIsConnected] = useState<boolean>(true);
  const [connectionState, setConnectionState] = useState<RingConnectionState>(ringService.getConnectionState());
  const [ringInfo, setRingInfo] = useState<RingInfo | null>(ringService.getInfo());
  const [lastSeen, setLastSeen] = useState<Date>(new Date());
  const [lastUpdate, setLastUpdate] = useState<Date>(new Date());
  const [isPolling, setIsPolling] = useState<boolean>(false);
  const [isHeartRateMonitoring, setIsHeartRateMonitoring] = useState<boolean>(false);
  const [isSpO2Monitoring, setIsSpO2Monitoring] = useState<boolean>(false);
  const [accelerometerData, setAccelerometerData] = useState<any>(null);
  const [isRawDataMode, setIsRawDataMode] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<TabId>('overview');

  /**
   * Handles incoming data from the ring service
   */
  const handleDataUpdate = useCallback((data: RingData) => {
    console.log('Dashboard received data update:', data);
    setRingData(prevData => {
      const newData = {
        ...prevData,
        ...data, // Merge new data with existing data
        timestamp: data.timestamp
      };
      console.log('Updated ring data:', newData);
      return newData;
    });
    setLastUpdate(new Date(data.timestamp));
  }, []);

  /**
   * Handles incoming accelerometer data from the ring service
   */
  const handleAccelerometerUpdate = useCallback((data: any) => {
    console.log('Dashboard received accelerometer update:', data);
    setAccelerometerData(data);
  }, []);

  /**
   * Requests data from the ring (battery, heart rate, steps)
   */
  const requestData = useCallback(async () => {
    if (!ringService.isConnected()) {
      setIsConnected(false);
      return;
    }

    try {
      // Request steps data on connection
      await ringService.requestSteps();

      // Note: Battery and heart rate are now manual - user clicks buttons to refresh
    } catch (error) {
      console.error('Failed to request initial data:', error);
      // Don't disconnect on single request failure
    }
  }, [ringService]);

  /**
   * Sets up data notifications and polling
   */
  useEffect(() => {
    const initializeDataStream = async () => {
      try {
        // Start notifications for real-time data
        await ringService.startNotifications(handleDataUpdate, handleAccelerometerUpdate);

        // Note: Automatic polling removed - now using manual buttons
        setIsPolling(false);

        // Initial data request
        await requestData();

      } catch (error) {
        console.error('Failed to initialize data stream:', error);
        setIsConnected(false);
      }
    };

    initializeDataStream();

    // Cleanup function
    return () => {
      setIsPolling(false);
    };
  }, [ringService, handleDataUpdate, requestData]);

  /**
   * Acompanha a conexão pelos eventos do serviço (sem polling).
   * A reconexão automática é feita pelo próprio ColmiRingService.
   */
  useEffect(() => {
    const apply = (state: RingConnectionState) => {
      setConnectionState(state);
      setIsConnected(state === 'connected');
      if (state === 'connected') {
        setRingInfo(ringService.getInfo());
      } else {
        setLastSeen(new Date());
      }
      // Uma sessão nova começa sem medições ativas.
      setIsHeartRateMonitoring(ringService.isHeartRateMonitoring());
      setIsSpO2Monitoring(ringService.isSpO2Monitoring());
      setIsRawDataMode(ringService.getRawDataMode());
    };
    apply(ringService.getConnectionState());
    return ringService.onConnectionChange(apply);
  }, [ringService]);

  /**
   * Reconexão manual ao mesmo anel (sem abrir o seletor).
   */
  const handleManualReconnect = useCallback(async () => {
    await ringService.reconnect();
  }, [ringService]);

  /**
   * Starts heart rate monitoring manually
   */
  const handleStartHeartRate = async () => {
    if (!ringService.isConnected()) {
      console.error('Ring is not connected');
      return;
    }

    try {
      await ringService.startRealTimeHeartRate();
      setIsHeartRateMonitoring(true);
      console.log('Heart rate monitoring started manually');
    } catch (error) {
      console.error('Failed to start heart rate monitoring:', error);
    }
  };

  /**
   * Stops heart rate monitoring manually
   */
  const handleStopHeartRate = async () => {
    if (!ringService.isConnected()) {
      console.error('Ring is not connected');
      return;
    }

    try {
      await ringService.stopRealTimeHeartRate();
      setIsHeartRateMonitoring(false);
      console.log('Heart rate monitoring stopped manually');
    } catch (error) {
      console.error('Failed to stop heart rate monitoring:', error);
    }
  };

  /**
   * Refreshes battery information manually
   */
  const handleRefreshBattery = async () => {
    if (!ringService.isConnected()) {
      console.error('Ring is not connected');
      return;
    }

    try {
      await ringService.requestBattery();
      console.log('Battery refresh requested manually');
    } catch (error) {
      console.error('Failed to refresh battery:', error);
    }
  };

  /**
   * Refreshes steps information manually
   */
  const handleRefreshSteps = async () => {
    if (!ringService.isConnected()) {
      console.error('Ring is not connected');
      return;
    }

    try {
      await ringService.requestSteps();
      console.log('Steps refresh requested manually');
    } catch (error) {
      console.error('Failed to refresh steps:', error);
    }
  };

  /**
   * Requests detailed step data with 15-minute intervals
   */
  const handleRequestDetailedSteps = async () => {
    if (!ringService.isConnected()) {
      console.error('Ring is not connected');
      return;
    }

    try {
      await ringService.requestDetailedSteps(0); // 0 = today
      console.log('Detailed steps data requested - watch for multiple packets');
    } catch (error) {
      console.error('Failed to request detailed steps:', error);
    }
  };

  /**
   * Starts SpO2 monitoring manually
   */
  const handleStartSpO2 = async () => {
    if (!ringService.isConnected()) {
      console.error('Ring is not connected');
      return;
    }

    try {
      await ringService.startRealTimeSpO2();
      setIsSpO2Monitoring(true);
      console.log('SpO2 monitoring started manually');
    } catch (error) {
      console.error('Failed to start SpO2 monitoring:', error);
    }
  };

  /**
   * Stops SpO2 monitoring manually
   */
  const handleStopSpO2 = async () => {
    if (!ringService.isConnected()) {
      console.error('Ring is not connected');
      return;
    }

    try {
      await ringService.stopRealTimeSpO2();
      setIsSpO2Monitoring(false);
      console.log('SpO2 monitoring stopped manually');
    } catch (error) {
      console.error('Failed to stop SpO2 monitoring:', error);
    }
  };

  /**
   * Starts raw accelerometer data mode
   */
  const handleStartRawData = async () => {
    if (!ringService.isConnected()) {
      console.error('Ring is not connected');
      return;
    }

    try {
      await ringService.startRawDataMode();
      setIsRawDataMode(true);
      console.log('Raw data mode started - accelerometer data incoming');
    } catch (error) {
      console.error('Failed to start raw data mode:', error);
    }
  };

  /**
   * Stops raw accelerometer data mode
   */
  const handleStopRawData = async () => {
    if (!ringService.isConnected()) {
      console.error('Ring is not connected');
      return;
    }

    try {
      await ringService.stopRawDataMode();
      setIsRawDataMode(false);
      setAccelerometerData(null); // Clear accelerometer data
      console.log('Raw data mode stopped');
    } catch (error) {
      console.error('Failed to stop raw data mode:', error);
    }
  };

  /**
   * Emergency stop all monitoring modes (stops ring flashing)
   */
  const handleStopAll = async () => {
    if (!ringService.isConnected()) {
      console.error('Ring is not connected');
      return;
    }

    try {
      console.log('🛑 Emergency Stop All - Stopping all monitoring modes...');

      // Stop all monitoring modes simultaneously
      const stopPromises = [];

      if (isHeartRateMonitoring) {
        stopPromises.push(ringService.stopRealTimeHeartRate());
      }

      if (isSpO2Monitoring) {
        stopPromises.push(ringService.stopRealTimeSpO2());
      }

      if (isRawDataMode) {
        stopPromises.push(ringService.stopRawDataMode());
      }

      // Wait for all stop commands to complete
      await Promise.all(stopPromises);

      // Update states
      setIsHeartRateMonitoring(false);
      setIsSpO2Monitoring(false);
      setIsRawDataMode(false);
      setAccelerometerData(null);

      console.log('✅ All monitoring stopped - Ring should stop flashing');

    } catch (error) {
      console.error('Error stopping all monitoring:', error);
      // Even if there's an error, update the states to reflect stopped status
      setIsHeartRateMonitoring(false);
      setIsSpO2Monitoring(false);
      setIsRawDataMode(false);
      setAccelerometerData(null);
    }
  };

  /**
   * Reboots the ring (restarts the device)
   */
  const handleRebootRing = async () => {
    if (!ringService.isConnected()) {
      console.error('Ring is not connected');
      return;
    }

    // Confirm reboot action
    const confirmed = window.confirm(
      '⚠️ Ring Reboot Confirmation\n\n' +
      'This will restart your ring device:\n' +
      '• Ring will disconnect and stop flashing\n' +
      '• Device will take 10-30 seconds to restart\n' +
      '• The app will reconnect automatically when it is back\n\n' +
      'Continue with reboot?'
    );

    if (!confirmed) {
      return;
    }

    try {
      console.log('🔄 Rebooting ring...');

      // Stop all monitoring first
      await handleStopAll();

      // Wait a moment for stop commands to process
      await new Promise(resolve => setTimeout(resolve, 1000));

      // Send reboot command (a reconexão automática cuida do resto)
      await ringService.rebootRing();

      console.log('✅ Ring reboot command sent - device is restarting');

    } catch (error) {
      console.error('Error rebooting ring:', error);
    }
  };

  /**
   * Handles manual disconnect
   */
  const handleDisconnect = async () => {
    try {
      // Stop all monitoring first
      await handleStopAll();
      // Then disconnect
      await ringService.disconnect();
      onDisconnected?.();
    } catch (error) {
      console.error('Error disconnecting:', error);
    }
  };

  /**
   * Handles calibration adjustments
   */
  const handleCalibration = useCallback((type: 'heartRate' | 'steps', offset: number) => {
    console.log(`Applying ${type} calibration: ${offset}`);
    // In a real implementation, you would store these calibration values
    // and apply them to incoming data
    localStorage.setItem(`colmi-calibration-${type}`, offset.toString());
  }, []);

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 p-4 md:p-6">
      <div className="max-w-7xl mx-auto">
        <DashboardHeader
          isConnected={isConnected}
          ringLabel={ringInfo ? `${ringInfo.model?.label ?? 'Anel'} (${ringInfo.name})` : undefined}
          lastUpdate={lastUpdate}
          isPolling={isPolling}
          onDisconnect={handleDisconnect}
          onStopAll={handleStopAll}
          onRebootRing={handleRebootRing}
          isAnyMonitoringActive={isHeartRateMonitoring || isSpO2Monitoring || isRawDataMode}
        />

        {/* Connection Status - Only show when disconnected or issues */}
        {(!isConnected || connectionState !== 'connected') && (
          <div className="mb-6">
            <ConnectionStatusCard
              isConnected={isConnected}
              connectionState={connectionState}
              lastSeen={!isConnected ? lastSeen : undefined}
              onReconnect={handleManualReconnect}
            />
          </div>
        )}

        {/* Tabbed Navigation */}
        <Tabs
          tabs={[
            { id: 'overview', label: 'Overview', icon: <Activity /> },
            { id: 'health', label: 'Health Metrics', icon: <Heart /> },
            { id: 'activity', label: 'Activity', icon: <TrendingUp /> },
            { id: 'sensors', label: 'Sensors', icon: <Zap /> },
            { id: 'raw', label: 'Sinais brutos', icon: <FlaskConical /> },
            { id: 'gestures', label: 'Gestures', icon: <Target /> },
            { id: 'drawing', label: 'Drawing', icon: <Paintbrush /> },
            { id: 'pointer', label: '3D Pointer', icon: <MousePointer /> },
            { id: 'settings', label: 'Advanced', icon: <Settings /> },
          ]}
          activeTab={activeTab}
          onChange={(tab) => setActiveTab(tab as TabId)}
        />

        {/* Overview Tab */}
        {activeTab === 'overview' && (
          <div className="space-y-6 tab-content">
            {/* Quick Stats - Compact 4-column grid */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <HeartRateCard
                heartRate={ringData.heartRate}
                isConnected={isConnected}
                isHeartRateMonitoring={isHeartRateMonitoring}
                onStartHeartRate={handleStartHeartRate}
                onStopHeartRate={handleStopHeartRate}
              />
              <SpO2Card
                spO2={ringData.spO2}
                isConnected={isConnected}
                isSpO2Monitoring={isSpO2Monitoring}
                onStartSpO2={handleStartSpO2}
                onStopSpO2={handleStopSpO2}
              />
              <StepsCard
                steps={ringData.steps}
                isConnected={isConnected}
                onRefreshSteps={handleRefreshSteps}
              />
              <BatteryCard
                battery={ringData.battery}
                isConnected={isConnected}
                onRefreshBattery={handleRefreshBattery}
              />
            </div>

            {/* Today's Activity Summary */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <LiveStepsCard
                steps={ringData.steps}
                isConnected={isConnected}
                onRefreshSteps={handleRefreshSteps}
              />
              <ActivityCard
                steps={ringData.steps}
                isConnected={isConnected}
                onRefreshActivity={handleRefreshSteps}
                onRequestDetailedSteps={handleRequestDetailedSteps}
              />
            </div>
          </div>
        )}

        {/* Health Metrics Tab */}
        {activeTab === 'health' && (
          <div className="space-y-6 tab-content">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <HeartRateCard
                heartRate={ringData.heartRate}
                isConnected={isConnected}
                isHeartRateMonitoring={isHeartRateMonitoring}
                onStartHeartRate={handleStartHeartRate}
                onStopHeartRate={handleStopHeartRate}
              />
              <SpO2Card
                spO2={ringData.spO2}
                isConnected={isConnected}
                isSpO2Monitoring={isSpO2Monitoring}
                onStartSpO2={handleStartSpO2}
                onStopSpO2={handleStopSpO2}
              />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <BatteryCard
                battery={ringData.battery}
                isConnected={isConnected}
                onRefreshBattery={handleRefreshBattery}
              />
              <DataQualityCard
                heartRate={ringData.heartRate}
                steps={ringData.steps}
                battery={ringData.battery}
                onCalibrate={handleCalibration}
                spO2={ringData.spO2}
              />
            </div>
          </div>
        )}

        {/* Activity Tab */}
        {activeTab === 'activity' && (
          <div className="space-y-6 tab-content">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <StepsCard
                steps={ringData.steps}
                isConnected={isConnected}
                onRefreshSteps={handleRefreshSteps}
              />
              <LiveStepsCard
                steps={ringData.steps}
                isConnected={isConnected}
                onRefreshSteps={handleRefreshSteps}
              />
            </div>
            <ActivityCard
              steps={ringData.steps}
              isConnected={isConnected}
              onRefreshActivity={handleRefreshSteps}
              onRequestDetailedSteps={handleRequestDetailedSteps}
            />
            <DailyStepsCard
              isConnected={isConnected}
              currentSteps={ringData.steps}
              ringService={ringService}
              onRequestDailyData={handleRequestDetailedSteps}
            />
          </div>
        )}

        {/* Sensors Tab */}
        {activeTab === 'sensors' && (
          <div className="space-y-6 tab-content">
            <AccelerometerCard
              isConnected={isConnected}
              isRawDataMode={isRawDataMode}
              accelerometerData={accelerometerData}
              onStartRawData={handleStartRawData}
              onStopRawData={handleStopRawData}
            />
            <DataQualityCard
              heartRate={ringData.heartRate}
              steps={ringData.steps}
              battery={ringData.battery}
              onCalibrate={handleCalibration}
              spO2={ringData.spO2}
            />
          </div>
        )}

        {/* Gestures Tab */}
        {activeTab === 'gestures' && (
          <div className="space-y-6 tab-content">
            <GestureTrainer
              isConnected={isConnected}
              isRawDataMode={isRawDataMode}
              accelerometerData={accelerometerData}
              onStartRawData={handleStartRawData}
              onStopRawData={handleStopRawData}
            />
          </div>
        )}

        {/* Drawing Tab */}
        {activeTab === 'drawing' && (
          <div className="space-y-6 tab-content">
            <DrawingCanvas
              isConnected={isConnected}
              isRawDataMode={isRawDataMode}
              accelerometerData={accelerometerData}
              onStartRawData={handleStartRawData}
              onStopRawData={handleStopRawData}
            />
          </div>
        )}

        {/* 3D Pointer Tab */}
        {activeTab === 'pointer' && (
          <div className="space-y-6 tab-content">
            <PointerControl
              isConnected={isConnected}
              isRawDataMode={isRawDataMode}
              accelerometerData={accelerometerData}
              onStartRawData={handleStartRawData}
              onStopRawData={handleStopRawData}
            />
          </div>
        )}

        {/* Sinais brutos: teste de viabilidade */}
        {activeTab === 'raw' && (
          <div className="space-y-6 tab-content">
            <RawSignalLab
              ringService={ringService}
              isConnected={isConnected}
              ringInfo={ringInfo}
              onStartRawData={async () => {
                await ringService.startRawDataMode();
                setIsRawDataMode(true);
              }}
              onStopRawData={async () => {
                await ringService.stopRawDataMode();
                setIsRawDataMode(false);
              }}
            />
          </div>
        )}

        {/* Advanced/Settings Tab */}
        {activeTab === 'settings' && (
          <div className="space-y-6 tab-content">
            <DataQualityCard
              heartRate={ringData.heartRate}
              steps={ringData.steps}
              battery={ringData.battery}
              onCalibrate={handleCalibration}
              spO2={ringData.spO2}
            />
            <RingInfoCard info={ringInfo} />
            <DebugInfo isConnected={isConnected} isPolling={isPolling} />
          </div>
        )}

        <StatusFooter lastUpdate={lastUpdate} />
      </div>
    </div>
  );
}
