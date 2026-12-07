import { describe, it, expect } from 'vitest';
import { securePath, normalizePath } from './fileService.js';

describe('Service : fileService.ts', () => {
    describe('securePath : chemin valide', () => {
        it('test cas nominal', () => {
            expect(securePath('ENSEEIHT/2A/SN/ASR')).toBe('ENSEEIHT/2A/SN/ASR');
        });

        it('test la ponctuation et les accents', () => {
            expect(securePath('ENSEEIHT/2A/Télécom & Réseaux/TP_1 (corrigé).pdf')).toBe(
                'ENSEEIHT/2A/Télécom & Réseaux/TP_1 (corrigé).pdf'
            );
        });

        it('test la normalisation des / multiples, au début, à la fin', () => {
            expect(securePath('  ///ENSEEIHT//2A///SN/  ')).toBe('ENSEEIHT/2A/SN');
            expect(securePath('ENSEEIHT\\2A\\SN')).toBe('ENSEEIHT/2A/SN');
        });
    });

    describe('securePath : sécurité', () => {
        it('test le bloquage des traversées', () => {
            expect(securePath('../etc/passwd')).toBeNull();
            expect(securePath('ENSEEIHT/../../secret')).toBeNull();
            expect(securePath('..')).toBeNull();
            expect(securePath('.')).toBeNull();
        });

        it("test le bloquage des traversées encodées dans l'URL", () => {
            expect(securePath('%2e%2e/etc/passwd')).toBeNull();
            expect(securePath('%252e%252e%252fetc%252fpasswd')).toBeNull();
            expect(securePath('ENSEEIHT/%2e%2e/secret')).toBeNull();
        });

        it('test le bloquage des caractères de controle', () => {
            expect(securePath('ENSEEIHT/file\0.pdf')).toBeNull();
            expect(securePath('ENSEEIHT/file\x07.pdf')).toBeNull();
            expect(securePath('ENSEEIHT/file\x1f.pdf')).toBeNull();
        });

        it('test le bloquage de fichiers cachés (.env)', () => {
            expect(securePath('.env')).toBeNull();
            expect(securePath('ENSEEIHT/.git/config')).toBeNull();
        });

        it('test les cas spéciaux (nom bide, espace, overflow, URL trop longues)', () => {
            expect(securePath('')).toBeNull();
            expect(securePath('   ')).toBeNull();
            expect(securePath('a'.repeat(501))).toBeNull();
            expect(securePath(Array(21).fill('dir').join('/'))).toBeNull();
        });
    });

    describe('normalizePath', () => {
        it('test la normalisation des noms', () => {
            expect(normalizePath('  Télécom & Réseaux (2A) - TD #1  ')).toBe('télécom_réseaux_2a_td_1');
        });
    });
});
