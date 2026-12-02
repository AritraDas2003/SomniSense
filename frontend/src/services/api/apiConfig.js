const configuredMockMode = import.meta.env?.VITE_USE_MOCK_API

// The app talks to the real backend unless mock mode is asked for explicitly.
export const useMockApi = configuredMockMode === 'true'
export const apiBaseUrl = import.meta.env?.VITE_API_BASE_URL || 'http://localhost:8081/api/v1'
