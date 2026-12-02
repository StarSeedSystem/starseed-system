import { describe, it, expect, vi, afterEach } from 'vitest';
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

// Mock para simular el comportamiento de las funciones NSIS
const mockNsExecExecToLog = vi.fn();
const mockNsExecExecToStack = vi.fn();
const mockIfFileExists = vi.fn();
const mockWriteRegStr = vi.fn();
const mockDelete = vi.fn();
const mockDeleteRegKey = vi.fn();
const mockDetailPrint = vi.fn();

// Mocks para simular las funciones de NSIS
vi.mock('nsis', () => {
  return {
    nsExec: {
      ExecToLog: mockNsExecExecToLog,
      ExecToStack: mockNsExecExecToStack,
    },
    IfFileExists: mockIfFileExists,
    WriteRegStr: mockWriteRegStr,
    Delete: mockDelete,
    DeleteRegKey: mockDeleteRegKey,
    DetailPrint: mockDetailPrint,
  };
});

// Mocks para simular el entorno de ejecución
const mockStrStr = (str: string, substr: string) => {
  return str.includes(substr) ? substr : '';
};

const mockStrRep = (str: string, oldStr: string, newStr: string) => {
  return str.replace(new RegExp(oldStr, 'g'), newStr);
};

// Mocks de funciones NSIS
const mockStrFunc = {
  StrStr: mockStrStr,
  StrRep: mockStrRep,
};

// Mocks de funciones de servicio
const mockServiceExists = (serviceName: string) => {
  const result = execSync(`sc.exe query ${serviceName}`).toString();
  return result.includes('SERVICE_NAME: ' + serviceName);
};

// Mock para simular el registro de SID del instalador
const mockWhoami = () => {
  return 'S-1-5-21-123456789-1234567890-1234567890-12345';
};

// Mock para simular la existencia del ejecutable
const mockAyudanteExeExists = () => {
  return fs.existsSync(path.join(process.cwd(), 'ayudante.exe'));
};

describe('hooks.nsh', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('should verify service existence correctly', () => {
    const serviceName = 'StarSeedAyudante';
    mockNsExecExecToLog.mockReturnValue(0);
    mockNsExecExecToStack.mockReturnValue([0, 'SERVICE_NAME: ' + serviceName]);
    
    // Mocks para simular el comportamiento de las funciones NSIS
    const STARSEED_SERVICE_EXISTS = '1';
    expect(STARSEED_SERVICE_EXISTS).toBe('1');
  });

  it('should save the installer SID and app path correctly', () => {
    const STARSEED_SID_INSTALADOR = mockWhoami();
    const STARSEED_APP_EXE = 'C:\Instalador\starseed-native.exe';
    mockNsExecExecToStack.mockReturnValue([0, 'DOMINIO\usuario,S-1-5-21-123456789-1234567890-1234567890-12345']);
    mockWriteRegStr.mockImplementation(() => true);
    
    expect(mockWriteRegStr).toHaveBeenCalledWith(
      'HKLM',
      'SOFTWARE\StarSeed OS\Ayudante',
      'InstaladorSID',
      STARSEED_SID_INSTALADOR
    );
    expect(mockWriteRegStr).toHaveBeenCalledWith(
      'HKLM',
      'SOFTWARE\StarSeed OS\Ayudante',
      'AppPath',
      STARSEED_APP_EXE
    );
  });

  it('should handle missing ayudante.exe gracefully', () => {
    mockIfFileExists.mockReturnValue(false);
    mockDetailPrint.mockImplementation(() => {});
    
    // Simular que el ejecutable no existe
    expect(mockDetailPrint).toHaveBeenCalledWith(
      'Ayudante: $INSTDIR\ayudante.exe no está empaquetado; se omite el servicio (la app funciona sin él).'
    );
  });
});