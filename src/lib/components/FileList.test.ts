import { render, screen, fireEvent } from '@testing-library/svelte';
import { describe, it, expect } from 'vitest';
import FileList from './FileList.svelte';
import type { FileData } from '#lib/types/types.js';

const mockFiles = (count: number): FileData[] =>
    Array.from({ length: count }, (_, i) => ({
        name: `Document_${String(i + 1).padStart(2, '0')}.pdf`,
        isDirectory: false,
        path: [`doc_${i + 1}.pdf`],
        type: 'TD' as FileData['type'],
        author: `author_${i + 1}`,
        date: '01/01/2026'
    }));

const getUrl = (f: FileData) => `/files/${f.name}`;

describe('Composant : FileList.svelte', () => {
    it('test du rendu de chaque fichier sans oubli', async () => {
        const total = 7;
        const files = mockFiles(total);
        const seen = new Set<string>();

        render(FileList, { props: { files, showPerPage: 3, getUrl } });

        const collectVisibleDocuments = () => {
            const items = screen.getAllByText(/^Document_\d+\.pdf$/);
            for (const item of items) {
                const text = item.textContent!;
                expect(seen.has(text)).toBe(false);
                seen.add(text);
            }
            return items.length;
        };

        // Page 1
        expect(collectVisibleDocuments()).toBe(3);
        expect(screen.queryByText('Document_04.pdf')).toBeNull();

        // Page 2
        const buttons = screen.getAllByRole('button');
        const nextBtn = buttons[buttons.length - 1];
        await fireEvent.click(nextBtn);

        expect(collectVisibleDocuments()).toBe(3);
        expect(screen.queryByText('Document_03.pdf')).toBeNull();
        expect(screen.queryByText('Document_07.pdf')).toBeNull();

        // Page 3
        await fireEvent.click(nextBtn);

        expect(collectVisibleDocuments()).toBe(1);
        expect(screen.getByText('Document_07.pdf')).toBeTruthy();

        // Tous les fichiers sont présents
        expect(seen.size).toBe(total);
    });

    it('test du cas ou le nombre de fichier est un multiple du nombre par page', () => {
        render(FileList, { props: { files: mockFiles(6), showPerPage: 3, getUrl } });

        expect(screen.getByText('Document_01.pdf')).toBeTruthy();
        expect(screen.getByText('Document_03.pdf')).toBeTruthy();
        expect(screen.queryByText('Document_04.pdf')).toBeNull();
        expect(screen.getAllByText(/^Document_\d+\.pdf$/)).toHaveLength(3);
    });

    it('test quand aucun fichier dans la liste', () => {
        const { unmount } = render(FileList, { props: { files: [], showPerPage: 3, getUrl } });
        expect(screen.queryAllByText(/^Document_/)).toHaveLength(0);
        unmount();

        render(FileList, { props: { files: mockFiles(1), showPerPage: 3, getUrl } });
        expect(screen.getByText('Document_01.pdf')).toBeTruthy();
    });

    it("test l'affichage par page vaut 1", () => {
        render(FileList, { props: { files: mockFiles(6), showPerPage: 1, getUrl } });

        expect(screen.getByText('Document_01.pdf')).toBeTruthy();
        expect(screen.queryByText('Document_02.pdf')).toBeNull();
        expect(screen.queryAllByText(/^Document_\d+\.pdf$/)).toHaveLength(1);
    });

    it("test l'affichage par page vaut 0", () => {
        render(FileList, { props: { files: mockFiles(6), showPerPage: 0, getUrl } });

        expect(screen.queryByText('Document_01.pdf')).toBeNull();
        expect(screen.queryByText('Document_02.pdf')).toBeNull();
        expect(screen.queryAllByText(/^Document_\d+\.pdf$/)).toHaveLength(0);
    });

    it('test de la recherche et la mise à jour dynamique du nombre de page', async () => {
        render(FileList, { props: { files: mockFiles(7), showPerPage: 3, getUrl } });

        const buttons = screen.getAllByRole('button');
        const nextBtn = buttons[buttons.length - 1];
        await fireEvent.click(nextBtn);

        expect(screen.queryByText('Document_01.pdf')).toBeNull();

        const searchInput = screen.getByPlaceholderText('Rechercher');
        await fireEvent.input(searchInput, { target: { value: 'Document_01' } });

        expect(screen.getByText('Document_01.pdf')).toBeTruthy();
    });

    it('test recherche par auteur', async () => {
        render(FileList, { props: { files: mockFiles(7), showPerPage: 3, getUrl } });

        const searchInput = screen.getByPlaceholderText('Rechercher');
        await fireEvent.input(searchInput, { target: { value: 'author_6' } });

        expect(screen.getByText('Document_06.pdf')).toBeTruthy();
        expect(screen.queryByText('Document_01.pdf')).toBeNull();
    });
});
