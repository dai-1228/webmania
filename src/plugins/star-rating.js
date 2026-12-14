'use strict';

export default {
  // get star rate of given notes
  getStarRating(notes, keys, time_scale) {
    // constants
    const strain_step = 400 * time_scale, weight_decay_base = 0.9, individual_decay_base = 0.125, overall_decay_base = 0.3, star_scaling_factor = 0.018;

    // get strain for each note without modifying the notes themselves
    var held_until = new Array(keys).fill(0);
    var individual_strains = new Array(notes.length);
    var overall_strains = new Array(notes.length);
    var previous_index = -1;
    notes.forEach((note, index) => {
        individual_strains[index] = new Array(keys).fill(0);
        overall_strains[index] = 1;

        if(previous_index == -1) {
            previous_index = index;
            return;
        }

        const previous_note = notes[previous_index];
        const time_elapsed = (note.startTime - previous_note.startTime) / time_scale / 1000;
        const individual_decay = individual_decay_base ** time_elapsed;
        const overall_decay = overall_decay_base ** time_elapsed;
        var hold_factor = 1, hold_addition = 0;

        for(var i = 0; i < keys; i++) {
            if(note.startTime < held_until[i] && note.endTime > held_until[i]) {
                hold_addition = 1;
            } else if(note.endTime == held_until[i]) {
                hold_addition = 0;
            } else if(note.endTime < held_until[i]) {
                hold_factor = 1.25;
            }
            individual_strains[index][i] = individual_strains[previous_index][i] * individual_decay;
        }
        held_until[note.key] = note.endTime;

        individual_strains[index][note.key] += 2 * hold_factor;
        overall_strains[index] = overall_strains[previous_index] * overall_decay + (1 + hold_addition) * hold_factor;

        previous_index = index;
    });

    // get difficulty for each interval
    var strain_table = [], max_strain = 0, interval_end_time = strain_step;
    previous_index = -1;
    notes.forEach((note, index) => {
        while(note.startTime > interval_end_time) {
            strain_table.push(max_strain);
            if(previous_index == -1) {
                max_strain = 0;
            } else {
                const previous_note = notes[previous_index];
                const individual_decay = individual_decay_base ** ((interval_end_time - previous_note.startTime) / 1000);
                const overall_decay = overall_decay_base ** ((interval_end_time - previous_note.startTime) / 1000);
                max_strain = individual_strains[previous_index][previous_note.key] * individual_decay + overall_strains[previous_index] * overall_decay;
            }
            interval_end_time += strain_step;
        }
        const strain = individual_strains[index][note.key] + overall_strains[index];
        if(strain > max_strain) max_strain = strain;
        previous_index = index;
    });

    // get total difficulty
    var difficulty = 0, weight = 1;
    strain_table.sort((x, y) => {return y - x});
    for(var i = 0; i < strain_table.length; i++) {
        difficulty += strain_table[i] * weight;
        weight *= weight_decay_base;
    }
    return difficulty * star_scaling_factor;
  }
}