// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { resolve, join } from 'path';
import { ban, unban } from '#lib/server/authService.js';
import { POST } from './+server.js';
import { StoragePaths } from '#lib/types/types.js';
import * as fs from 'fs';
import * as authService from '#lib/server/authService.js';
import * as logService from '#lib/server/logService.js';
import * as xattr from 'fs-xattr';

// Utilisation de l'IA pour ce test, review faite

const hoisted = vi.hoisted(() => ({
    realIsBan: null as unknown as typeof authService.isBan
}));

vi.mock('fs', () => ({
    writeFileSync: vi.fn(),
    existsSync: vi.fn(),
    mkdirSync: vi.fn(),
    readFileSync: vi.fn()
}));

vi.mock('fs-xattr', () => ({
    setAttributeSync: vi.fn()
}));

vi.mock('#lib/server/authService.js', async importOriginal => {
    const actual = await importOriginal<typeof import('#lib/server/authService.js')>();
    hoisted.realIsBan = actual.isBan;
    return {
        ...actual,
        isBan: vi.fn(actual.isBan)
    };
});

vi.mock('#lib/server/logService.js', () => ({
    NewLog: vi.fn()
}));

const BASE_DIR = resolve(StoragePaths.DEFAULT_DB_LOCATION);

/** Crée un fichier PDF factice avec la signature valide (%PDF -> 0x25504446) ou invalide */
function createMockFile(
    options: {
        name?: string;
        type?: string;
        size?: number;
        validMagicBytes?: boolean;
    } = {}
): File {
    const { name = 'test.pdf', type = 'application/pdf', size = 1024, validMagicBytes = true } = options;

    const buffer = new Uint8Array(size);
    if (validMagicBytes && size >= 4) {
        // signature du pdf
        buffer[0] = 0x25;
        buffer[1] = 0x50;
        buffer[2] = 0x44;
        buffer[3] = 0x46;
    } else if (size >= 4) {
        buffer[0] = 0x00;
        buffer[1] = 0x01;
        buffer[2] = 0x02;
        buffer[3] = 0x03;
    }

    return new File([buffer], name, { type });
}

/** Construit une Request avec FormData */
function createUploadRequest(fields: Record<string, string | File | undefined>): Request {
    const formData = new FormData();
    for (const [key, value] of Object.entries(fields)) {
        if (value !== undefined) {
            formData.append(key, value);
        }
    }
    return new Request('http://localhost/api/add-document', {
        method: 'POST',
        body: formData
    });
}

/** Simule l'événement SvelteKit passé à POST */
function createEvent(request: Request, user: { name?: string; nickname?: string } | null = { name: 'jean.dupont' }) {
    return {
        request,
        locals: {
            auth: vi.fn().mockResolvedValue(user ? { user } : null)
        }
    } as unknown as Parameters<typeof POST>[0];
}

describe('API : /api/add-document (+server.ts)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        // retire les stdout
        vi.spyOn(console, 'log').mockImplementation(() => {});
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.mocked(authService.isBan).mockReset();
        vi.mocked(authService.isBan).mockReturnValue(false);
        vi.mocked(fs.existsSync).mockReset();
        vi.mocked(fs.existsSync).mockReturnValueOnce(false).mockReturnValueOnce(true);
    });

    describe('Authentification et permissions', () => {
        it('test rejet si utilisateur non connecté (401)', async () => {
            const req = createUploadRequest({ document: createMockFile() });
            const res = await POST(createEvent(req, null));

            expect(res.status).toBe(401);
            const body = await res.json();
            expect(body.error).toBe('Unauthorized');
        });

        it('test rejet si utilisateur banni (403)', async () => {
            vi.mocked(authService.isBan).mockReturnValue(true);

            const req = createUploadRequest({ document: createMockFile() });
            const res = await POST(createEvent(req));

            expect(res.status).toBe(403);
            const body = await res.json();
            expect(body.error).toBe('Forbidden');
        });
    });

    describe('Intégration : ban() bloque bien l’upload', () => {
        let fakeDisk: Record<string, string> = {};

        beforeEach(() => {
            vi.clearAllMocks();
            fakeDisk = {};
            vi.mocked(authService.isBan).mockReset();
            vi.mocked(authService.isBan).mockImplementation(hoisted.realIsBan);

            vi.mocked(fs.existsSync).mockReset();
            vi.mocked(fs.existsSync).mockImplementation(p => String(p) in fakeDisk);
            vi.mocked(fs.readFileSync).mockImplementation(p => fakeDisk[String(p)] ?? '[]');
            vi.mocked(fs.writeFileSync).mockImplementation((p, data) => {
                fakeDisk[String(p)] = String(data);
            });
        });

        it('empêche un utilisateur banni via ban() d’uploader un document, puis l’autorise après unban()', async () => {
            const makeReq = () => {
                const formData = new FormData();
                const pdf = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], 'test.pdf', {
                    type: 'application/pdf'
                });
                formData.append('document', pdf);
                formData.append('path', join(BASE_DIR, 'ENSEEIHT/2A/ASR'));
                formData.append('type', 'TD');
                formData.append('date', '2026');
                return new Request('http://localhost/api/add-document', { method: 'POST', body: formData });
            };

            const event = (req: Request) =>
                ({
                    request: req,
                    locals: { auth: vi.fn().mockResolvedValue({ user: { name: 'jean.dupont', nickname: 'jean.dupont' } }) }
                }) as unknown as Parameters<typeof POST>[0];

            // bannissement
            ban('jean.dupont');

            // lancer l'upload -> refusé (403)
            const bannedRes = await POST(event(makeReq()));
            expect(bannedRes.status).toBe(403);

            // débannissement -> autorisé (201)
            unban('jean.dupont');
            const unbannedRes = await POST(event(makeReq()));
            expect(unbannedRes.status).toBe(201);
        });
    });

    describe('Intégrité du fichier (checkFileIntegrity)', () => {
        it('test rejet si fichier manquant (400)', async () => {
            const req = createUploadRequest({ path: join(BASE_DIR, 'ENSEEIHT') });

            await expect(POST(createEvent(req))).rejects.toMatchObject({
                status: 400
            });
        });

        it('test rejet si fichier > 10 Mo (400)', async () => {
            const oversizedFile = createMockFile({ size: 10 * 1024 * 1024 + 1 });
            const req = createUploadRequest({
                document: oversizedFile,
                path: join(BASE_DIR, 'ENSEEIHT')
            });

            await expect(POST(createEvent(req))).rejects.toMatchObject({
                status: 400
            });
        });

        it('test rejet si mauvais type MIME (400)', async () => {
            const wrongMimeFile = createMockFile({ type: 'image/png' });
            const req = createUploadRequest({
                document: wrongMimeFile,
                path: join(BASE_DIR, 'ENSEEIHT')
            });

            await expect(POST(createEvent(req))).rejects.toMatchObject({
                status: 400
            });
        });

        it('test rejet si mauvaise signature PDF / magic bytes (400)', async () => {
            const fakePdf = createMockFile({ type: 'application/pdf', validMagicBytes: false });
            const req = createUploadRequest({
                document: fakePdf,
                path: join(BASE_DIR, 'ENSEEIHT')
            });

            await expect(POST(createEvent(req))).rejects.toMatchObject({
                status: 400
            });
        });
    });

    describe('Sauvegarde, sécurité des chemins & nommage', () => {
        it('test bloquage si le chemin sort de BASE_DIR (403)', async () => {
            vi.mocked(fs.existsSync).mockReset().mockReturnValue(false);

            const req = createUploadRequest({
                document: createMockFile(),
                path: '/tmp/hors_base_dir',
                type: 'TD',
                date: '2026',
                number: '1'
            });

            const res = await POST(createEvent(req));
            expect(res.status).toBe(403);
            expect(fs.writeFileSync).not.toHaveBeenCalled();
        });

        it('test cas nominal : écriture du fichier, attributs xattr et log (201)', async () => {
            const targetDir = join(BASE_DIR, 'ENSEEIHT/2A/ASR');
            const req = createUploadRequest({
                document: createMockFile(),
                path: targetDir,
                type: 'TD',
                date: '2026',
                number: '2',
                correction: 'on'
            });

            const res = await POST(createEvent(req));
            expect(res.status).toBe(201);

            const expectedPath = join(targetDir, 'TD2 - 2026  - corrigé.pdf');
            expect(fs.mkdirSync).toHaveBeenCalledWith(targetDir, { recursive: true });
            expect(fs.writeFileSync).toHaveBeenCalledWith(expectedPath, expect.any(Buffer), { mode: 0o644 });
            expect(xattr.setAttributeSync).toHaveBeenCalledWith(expectedPath, 'user.author', 'jean.dupont');
            expect(logService.NewLog).toHaveBeenCalledOnce();
        });

        it('test incrémentation du compteur si le fichier existe déjà (generateName)', async () => {
            const targetDir = join(BASE_DIR, 'ENSEEIHT/2A/ASR');
            // 1er appel (nom de base) -> true, 2e appel (- 1) -> true, 3e appel (- 2) -> false, 4e appel (vérif après write) -> true
            vi.mocked(fs.existsSync)
                .mockReset()
                .mockReturnValueOnce(true)
                .mockReturnValueOnce(true)
                .mockReturnValueOnce(false)
                .mockReturnValueOnce(true);

            const req = createUploadRequest({
                document: createMockFile(),
                path: targetDir,
                type: 'Examen',
                date: '2026',
                retake: 'on'
            });

            const res = await POST(createEvent(req));
            expect(res.status).toBe(201);

            const expectedPath = join(targetDir, 'Examen Session 2 - 2026  - 2.pdf');
            expect(fs.writeFileSync).toHaveBeenCalledWith(expectedPath, expect.any(Buffer), { mode: 0o644 });
        });

        it('test résilience si fs-xattr échoue (système de fichiers non supporté)', async () => {
            vi.mocked(xattr.setAttributeSync).mockImplementation(() => {
                throw new Error('ENOTSUP');
            });

            const targetDir = join(BASE_DIR, 'ENSEEIHT/2A/ASR');
            const req = createUploadRequest({
                document: createMockFile(),
                path: targetDir,
                type: 'CM',
                date: '2026'
            });

            const res = await POST(createEvent(req));
            expect(res.status).toBe(201);
        });
    });
});
