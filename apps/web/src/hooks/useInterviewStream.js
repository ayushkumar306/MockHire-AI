import { useEffect, useRef, useState, useCallback } from 'react';
import { buildApiUrl, getApiBaseUrl } from '../config/api.js';

const EVENT_TYPES = [
  'NODE_STARTED',
  'NODE_COMPLETED',
  'TEST_CASE_RESULT',
  'FOLLOW_UP_QUESTION',
  'INTERRUPT_REQUIRED',
  'SCORECARD_READY',
  'WORKER_ERROR'
];

export function useInterviewStream({ sessionId, token, apiBase = getApiBaseUrl() }) {
  const [connectionStatus, setConnectionStatus] = useState('disconnected');
  const [events, setEvents] = useState([]);
  const [nodeStates, setNodeStates] = useState({});
  const [testResults, setTestResults] = useState(null);
  const [followUp, setFollowUp] = useState(null);
  const [interruptData, setInterruptData] = useState(null);
  const [scorecard, setScorecard] = useState(null);

  const retryCountRef = useRef(0);
  const retryTimerRef = useRef(null);
  const sourceRef = useRef(null);

  const resetStream = useCallback(() => {
    setEvents([]);
    setNodeStates({});
    setTestResults(null);
    setFollowUp(null);
    setInterruptData(null);
    setScorecard(null);
  }, []);

  useEffect(() => {
    if (!sessionId || !token) {
      setConnectionStatus('disconnected');
      return undefined;
    }

    let isUnmounted = false;

    const handleParsedEvent = (type, data) => {
      setEvents((prev) => [...prev, { ...data, type }]);

      if (type === 'NODE_STARTED' && data.node) {
        setNodeStates((prev) => ({
          ...prev,
          [data.node]: {
            status: 'running',
            message: data.message,
            startedAt: Date.now(),
            updatedAt: data.timestamp
          }
        }));
      } else if (type === 'NODE_COMPLETED' && data.node) {
        setNodeStates((prev) => {
          const prevNode = prev[data.node] || {};
          const completedAt = Date.now();
          const durationMs =
            typeof data.executionTimeMs === 'number' && data.node === 'runSandbox'
              ? data.executionTimeMs
              : prevNode.startedAt
                ? Math.max(1, completedAt - prevNode.startedAt)
                : null;
          return {
            ...prev,
            [data.node]: {
              ...prevNode,
              status: 'completed',
              data,
              completedAt,
              durationMs,
              updatedAt: data.timestamp
            }
          };
        });
      } else if (type === 'TEST_CASE_RESULT') {
        setTestResults(data);
      } else if (type === 'FOLLOW_UP_QUESTION') {
        setFollowUp(data);
      } else if (type === 'INTERRUPT_REQUIRED') {
        setNodeStates((prev) => ({
          ...prev,
          hitlGate: { status: 'awaiting_review', message: 'Awaiting mentor approval', updatedAt: data.timestamp }
        }));
        setInterruptData(data);
      } else if (type === 'SCORECARD_READY') {
        setInterruptData(null);
        setScorecard(data.scorecard);
      }
    };

    const connect = () => {
      if (isUnmounted) return;
      setConnectionStatus('connecting');

      const streamUrl = buildApiUrl(
        `/api/sessions/${sessionId}/stream?token=${encodeURIComponent(token)}`,
        apiBase
      );
      const es = new EventSource(streamUrl);
      sourceRef.current = es;

      es.onopen = () => {
        if (isUnmounted) return;
        retryCountRef.current = 0;
        setConnectionStatus('connected');
      };

      for (const eventType of EVENT_TYPES) {
        es.addEventListener(eventType, (evt) => {
          try {
            const parsed = JSON.parse(evt.data);
            handleParsedEvent(eventType, parsed);
          } catch {
            // Ignore malformed SSE payload
          }
        });
      }

      es.onerror = () => {
        if (isUnmounted) return;
        es.close();
        setConnectionStatus('reconnecting');
        const backoffMs = Math.min(15_000, 1000 * Math.pow(2, retryCountRef.current));
        retryCountRef.current += 1;
        retryTimerRef.current = setTimeout(connect, backoffMs);
      };
    };

    connect();

    return () => {
      isUnmounted = true;
      clearTimeout(retryTimerRef.current);
      if (sourceRef.current) {
        sourceRef.current.close();
      }
    };
  }, [sessionId, token, apiBase]);

  return {
    connectionStatus,
    events,
    nodeStates,
    testResults,
    followUp,
    interruptData,
    scorecard,
    resetStream
  };
}
