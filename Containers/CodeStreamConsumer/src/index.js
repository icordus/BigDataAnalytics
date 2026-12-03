const express = require('express');
const formidable = require('formidable');
const fs = require('fs/promises');
const path = require('path');
const app = express();
const PORT = 3000;

const Timer = require('./Timer');
const CloneDetector = require('./CloneDetector');
const CloneStorage = require('./CloneStorage');
const FileStorage = require('./FileStorage');


// Express and Formidable stuff to receice a file for further processing
// --------------------
const form = formidable({multiples:false});

app.post('/', fileReceiver );
function fileReceiver(req, res, next) {
    form.parse(req, (err, fields, files) => {
        fs.readFile(files.data.filepath, { encoding: 'utf8' })
            .then( data => { return processFile(fields.name, data); });
    });
    return res.end('');
}

app.get('/', viewClones );

const server = app.listen(PORT, () => { console.log('Listening for files on port', PORT); });


// Page generation for viewing current progress
// --------------------
function getStatistics() {
    let cloneStore = CloneStorage.getInstance();
    let fileStore = FileStorage.getInstance();
    let output = 'Processed ' + fileStore.numberOfFiles + ' files containing ' + cloneStore.numberOfClones + ' clones.'
    return output;
}

function lastFileTimersHTML() {
    if (!lastFile) return '';
    let output = '<p>Timers for last file processed:</p>\n<ul>\n'
    let timers = Timer.getTimers(lastFile);
    for (const timerName of Object.keys(timers)) {
        output += '<li>' + timerName + ': ' + (timers[timerName] / (1000n)) + ' µs\n'
    }
    output += '</ul>\n';
    return output;
}

function listClonesHTML() {
    let cloneStore = CloneStorage.getInstance();
    let output = '';

    cloneStore.clones.forEach( clone => {
        output += '<hr>\n';
        output += '<h2>Source File: ' + clone.sourceName + '</h2>\n';
        output += '<p>Starting at line: ' + clone.sourceStart + ' , ending at line: ' + clone.sourceEnd + '</p>\n';
        output += '<ul>';
        clone.targets.forEach( target => {
            output += '<li>Found in ' + target.name + ' starting at line ' + target.startLine + '\n';            
        });
        output += '</ul>\n'
        output += '<h3>Contents:</h3>\n<pre><code>\n';
        output += clone.originalCode;
        output += '</code></pre>\n';
    });

    return output;
}

function listProcessedFilesHTML() {
    let fs = FileStorage.getInstance();
    let output = '<HR>\n<H2>Processed Files</H2>\n'
    output += fs.filenames.reduce( (out, name) => {
        out += '<li>' + name + '\n';
        return out;
    }, '<ul>\n');
    output += '</ul>\n';
    return output;
}

function viewClones(req, res, next) {
    let page='<HTML><HEAD><TITLE>CodeStream Clone Detector</TITLE></HEAD>\n';
    page += '<BODY><H1>CodeStream Clone Detector</H1>\n';
    page += '<P>' + getStatistics() + '</P>\n';
    page += lastFileTimersHTML() + '\n';
    page += listClonesHTML() + '\n';
    page += listProcessedFilesHTML() + '\n';
    page += '</BODY></HTML>';
    res.send(page);
}

// Some helper functions
// --------------------
// PASS is used to insert functions in a Promise stream and pass on all input parameters untouched.
PASS = fn => d => {
    try {
        fn(d);
        return d;
    } catch (e) {
        throw e;
    }
};

const STATS_FREQ = 100;
const URL = process.env.URL || 'http://localhost:8080/';
const PERFORMANCE_CSV_PATH = process.env.PERFORMANCE_CSV_PATH || '/data/performance.csv';
const PERFORMANCE_CSV_HEADER = [
    'processed_files',
    'detected_clones',
    'last_processing_time_ms',
    'last_matching_time_ms',
    'average_processing_time_last_100_ms',
    'average_matching_time_last_100_ms',
    'heap_used_mib',
    'rss_mib',
    'elapsed_processing_time_ms'
].join(',');
const MEBIBYTE = 1024 * 1024;
const applicationStartTime = process.hrtime.bigint();
var lastFile = null;
// Keep only batch sums to bound memory use.
let processingTimeWindowMs = 0;
let matchingTimeWindowMs = 0;
let csvWriteQueue = Promise.resolve();

async function appendPerformanceStats(values) {
    await fs.mkdir(path.dirname(PERFORMANCE_CSV_PATH), { recursive: true });
    const csvFile = await fs.open(PERFORMANCE_CSV_PATH, 'a+');
    try {
        if ((await csvFile.stat()).size === 0) {
            await csvFile.writeFile(PERFORMANCE_CSV_HEADER + '\n');
        }
        await csvFile.writeFile(values.join(',') + '\n');
    } finally {
        await csvFile.close();
    }
}

function queuePerformanceStats(values) {
    const write = csvWriteQueue.then(
        () => appendPerformanceStats(values),
        () => appendPerformanceStats(values)
    );
    csvWriteQueue = write;
    return write;
}

async function maybePrintStatistics(file, cloneDetector, cloneStore) {
    const lastProcessingTimeMs = Timer.getDurationMilliseconds(file, 'total');
    const lastMatchingTimeMs = Timer.getDurationMilliseconds(file, 'match');
    processingTimeWindowMs += lastProcessingTimeMs;
    matchingTimeWindowMs += lastMatchingTimeMs;

    const processedFiles = cloneDetector.numberOfProcessedFiles;
    if (processedFiles % STATS_FREQ === 0) {
        const averageProcessingTimeMs = processingTimeWindowMs / STATS_FREQ;
        const averageMatchingTimeMs = matchingTimeWindowMs / STATS_FREQ;
        processingTimeWindowMs = 0;
        matchingTimeWindowMs = 0;

        const memory = process.memoryUsage();
        const csvValues = [
            processedFiles,
            cloneStore.numberOfClones,
            lastProcessingTimeMs.toFixed(3),
            lastMatchingTimeMs.toFixed(3),
            averageProcessingTimeMs.toFixed(3),
            averageMatchingTimeMs.toFixed(3),
            (memory.heapUsed / MEBIBYTE).toFixed(3),
            (memory.rss / MEBIBYTE).toFixed(3),
            Timer.getElapsedMilliseconds(applicationStartTime).toFixed(3)
        ];
        await queuePerformanceStats(csvValues);

        console.log('Processed', processedFiles, 'files and found', cloneStore.numberOfClones, 'clones.');
        console.log(
            'Last file processing:', lastProcessingTimeMs.toFixed(3), 'ms;',
            'matching:', lastMatchingTimeMs.toFixed(3), 'ms.'
        );
        console.log('Performance statistics written to', PERFORMANCE_CSV_PATH);
        console.log('List of found clones available at', URL);
    }

    return file;
}

// Processing of the file
// --------------------
function processFile(filename, contents) {
    let cd = new CloneDetector();
    let cloneStore = CloneStorage.getInstance();

    return Promise.resolve({name: filename, contents: contents} )
        //.then( PASS( (file) => console.log('Processing file:', file.name) ))
        .then( (file) => Timer.startTimer(file, 'total') )
        .then( (file) => cd.preprocess(file) )
        .then( (file) => cd.transform(file) )

        .then( (file) => Timer.startTimer(file, 'match') )
        .then( (file) => cd.matchDetect(file) )
        .then( (file) => cloneStore.storeClones(file) )
        .then( (file) => Timer.endTimer(file, 'match') )

        .then( (file) => cd.storeFile(file) )
        .then( (file) => Timer.endTimer(file, 'total') )
        .then( (file) => {
            lastFile = file;
            return maybePrintStatistics(file, cd, cloneStore);
        })
        .catch(error => {
            console.error('File processing failed:', error);
        });
};

/*
1. Preprocessing: Remove uninteresting code, determine source and comparison units/granularities
2. Transformation: One or more extraction and/or transformation techniques are applied to the preprocessed code to obtain an intermediate representation of the code.
3. Match Detection: Transformed units (and/or metrics for those units) are compared to find similar source units.
4. Formatting: Locations of identified clones in the transformed units are mapped to the original code base by file location and line number.
5. Post-Processing and Filtering: Visualisation of clones and manual analysis to filter out false positives
6. Aggregation: Clone pairs are aggregated to form clone classes or families, in order to reduce the amount of data and facilitate analysis.
*/
