const emptyLine = /^\s*$/;
const oneLineComment = /\/\/.*/;
const oneLineMultiLineComment = /\/\*.*?\*\//; 
const openMultiLineComment = /\/\*+[^\*\/]*$/;
const closeMultiLineComment = /^[\*\/]*\*+\//;

const SourceLine = require('./SourceLine');
const FileStorage = require('./FileStorage');
const Clone = require('./Clone');

const DEFAULT_CHUNKSIZE=5;
const configuredChunkSize = Number(process.env.CHUNKSIZE || DEFAULT_CHUNKSIZE);

if (!Number.isInteger(configuredChunkSize) || configuredChunkSize <= 0) {
    throw new RangeError('CHUNKSIZE must be a positive integer.');
}

class CloneDetector {
    #myChunkSize = configuredChunkSize;
    #myFileStore = FileStorage.getInstance();

    constructor() {
    }

    // Private Methods
    // --------------------
    #filterLines(file) {
        let lines = file.contents.split('\n');
        let inMultiLineComment = false;
        file.lines=[];

        for (let i = 0; i < lines.length; i++) {
            let line = lines[i];

            if ( inMultiLineComment ) {
                if ( -1 != line.search(closeMultiLineComment) ) {
                    line = line.replace(closeMultiLineComment, '');
                    inMultiLineComment = false;
                } else {
                    line = '';
                }
            }

            line = line.replace(emptyLine, '');
            line = line.replace(oneLineComment, '');
            line = line.replace(oneLineMultiLineComment, '');
            
            if ( -1 != line.search(openMultiLineComment) ) {
                line = line.replace(openMultiLineComment, '');
                inMultiLineComment = true;
            }

            file.lines.push( new SourceLine(i+1, line.trim()) );
        }
       
        return file;
    }

    #getContentLines(file) {
        return file.lines.filter( line => line.hasContent() );        
    }


    #chunkify(file) {
        let chunkSize = this.#myChunkSize;
        let lines = this.#getContentLines(file);
        file.chunks=[];

        for (let i = 0; i <= lines.length-chunkSize; i++) {
            let chunk = lines.slice(i, i+chunkSize);
            file.chunks.push(chunk);
        }
        return file;
    }
    
    #chunkMatch(first, second) {
        if (first.length !== second.length) { return false; }
        for (let idx=0; idx < first.length; idx++) {
            if (!first[idx].equals(second[idx])) { return false; }
        }

        return true;
    }

    #filterCloneCandidates(file, compareFile) {
        file.instances = file.instances || [];
        for (const sourceChunk of file.chunks) {
            for (const targetChunk of compareFile.chunks) {
                if (this.#chunkMatch(sourceChunk, targetChunk)) {
                    file.instances.push(
                        new Clone(file.name, compareFile.name, sourceChunk, targetChunk)
                    );
                }
            }
        }
        return file;
    }
     
    #expandCloneCandidates(file) {
        file.instances = file.instances.reduce((expanded, candidate) => {
            const previous = expanded.find(clone => clone.maybeExpandWith(candidate));
            if (!previous) {
                expanded.push(candidate);
            }
            return expanded;
        }, []);
        return file;
    }
    
    #consolidateClones(file) {
        file.instances = file.instances.reduce((unique, candidate) => {
            const existing = unique.find(clone => clone.equals(candidate));
            if (existing) {
                existing.addTarget(candidate);
            } else {
                unique.push(candidate);
            }
            return unique;
        }, []);
        return file;
    }
    

    // Public Processing Steps
    // --------------------
    preprocess(file) {
        return new Promise( (resolve, reject) => {
            if (!file.name.endsWith('.java') ) {
                reject(file.name + ' is not a java file. Discarding.');
            } else if(this.#myFileStore.isFileProcessed(file.name)) {
                reject(file.name + ' has already been processed.');
            } else {
                resolve(file);
            }
        });
    }

    transform(file) {
        file = this.#filterLines(file);
        file = this.#chunkify(file);
        return file;
    }

    matchDetect(file) {
        let allFiles = this.#myFileStore.getAllFiles();
        file.instances = file.instances || [];
        for (let f of allFiles) {
            file = this.#filterCloneCandidates(file, f);
        }

        file = this.#expandCloneCandidates(file);
        file = this.#consolidateClones(file);
        return file;
    }

    pruneFile(file) {
        delete file.lines;
        delete file.instances;
        return file;
    }
    
    storeFile(file) {
        this.#myFileStore.storeFile(this.pruneFile(file));
        return file;
    }

    get numberOfProcessedFiles() { return this.#myFileStore.numberOfFiles; }
}

module.exports = CloneDetector;
